from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    AIConversationViewSet,
    AIMessageViewSet,
    AIToolCallViewSet,
    AnalyticsChatView,
    AnalyticsTranscribeView,
)

router = DefaultRouter()
router.register(r'conversations', AIConversationViewSet)
router.register(r'messages', AIMessageViewSet)
router.register(r'tool-calls', AIToolCallViewSet)

urlpatterns = [
    path('chat/', AnalyticsChatView.as_view(), name='analytics-chat'),
    path('transcribe/', AnalyticsTranscribeView.as_view(), name='analytics-transcribe'),
] + router.urls