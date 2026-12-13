from rest_framework import status, viewsets
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from users.views import ensure_user_workspace

from .ai.ai_service import query_database_assistant
from .ai.whisper_service import transcribe_audio
from .models import AIConversation, AIMessage, AIToolCall
from .serializers import AIConversationSerializer, AIMessageSerializer, AIToolCallSerializer


class AIConversationViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = AIConversation.objects.all()
    serializer_class = AIConversationSerializer

    def get_queryset(self):
        organization = ensure_user_workspace(self.request.user)
        return self.queryset.filter(organization=organization)


class AIMessageViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = AIMessage.objects.all()
    serializer_class = AIMessageSerializer

    def get_queryset(self):
        organization = ensure_user_workspace(self.request.user)
        return self.queryset.filter(conversation__organization=organization)


class AIToolCallViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = AIToolCall.objects.all()
    serializer_class = AIToolCallSerializer

    def get_queryset(self):
        organization = ensure_user_workspace(self.request.user)
        return self.queryset.filter(conversation__organization=organization)


class AnalyticsChatView(APIView):
    """Tenant-isolated AI chat endpoint; always scoped strictly to request.user's organization."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        message = request.data.get("message")
        if not isinstance(message, str) or not message.strip():
            return Response(
                {"detail": "The message field is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        organization_id = ensure_user_workspace(request.user).organization_id

        try:
            answer = query_database_assistant(message, organization_id=organization_id)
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


class AudioTranscriptionView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        audio = request.FILES.get("audio")
        if audio is None:
            return Response(
                {"detail": "An 'audio' file is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            transcript = transcribe_audio(audio)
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
        return Response({"text": transcript}, status=status.HTTP_200_OK)
