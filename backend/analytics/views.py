from rest_framework import status, viewsets
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from backend.permissions import (
    IsAuthenticatedAndActive,
    OrganizationScopedQuerysetMixin,
)
from users.views import ensure_user_workspace

from .ai.ai_service import query_database_assistant
from .ai.whisper_service import transcribe_audio
from .models import AIConversation, AIMessage, AIToolCall
from .serializers import AIConversationSerializer, AIMessageSerializer, AIToolCallSerializer


class AIConversationViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = AIConversation.objects.all()
    serializer_class = AIConversationSerializer


class AIMessageViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = AIMessage.objects.all()
    serializer_class = AIMessageSerializer
    organization_lookup = 'conversation__organization_id'


class AIToolCallViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = AIToolCall.objects.all()
    serializer_class = AIToolCallSerializer
    organization_lookup = 'conversation__organization_id'


class AnalyticsChatView(APIView):
    """Tenant-isolated AI chat endpoint; always scoped strictly to request.user's organization."""

    permission_classes = [IsAuthenticatedAndActive]

    def post(self, request):
        message = request.data.get("message")
        if not isinstance(message, str) or not message.strip():
            return Response(
                {"detail": "The message field is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        organization_id = ensure_user_workspace(request.user)

        try:
            answer = query_database_assistant(
                message,
                organization_id=organization_id,
                branch_id=request.data.get("branch_id"),
            )
        except ValueError as error:
            return Response(
                {"detail": str(error)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except RuntimeError as error:
            return Response(
                {"detail": str(error)},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response(
            {
                "message": {
                    "message_id": None,
                    "role": "assistant",
                    "content": answer,
                },
                "tool_call": None,
            },
            status=status.HTTP_200_OK,
        )


class AnalyticsTranscribeView(APIView):
    """Local Whisper speech-to-text endpoint for voice prompts."""

    permission_classes = [IsAuthenticatedAndActive]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        audio_file = request.FILES.get("audio")
        if audio_file is None:
            return Response(
                {"detail": "An 'audio' file is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            text = transcribe_audio(audio_file)
        except ValueError as error:
            return Response(
                {"detail": str(error)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except RuntimeError as error:
            return Response(
                {"detail": str(error)},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response({"text": text}, status=status.HTTP_200_OK)
