from rest_framework import viewsets

from backend.permissions import OrganizationScopedQuerysetMixin

from .models import Branch, Organization, OrganizationSetting
from .serializers import BranchSerializer, OrganizationSerializer, OrganizationSettingSerializer


class OrganizationViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = Organization.objects.all()
    serializer_class = OrganizationSerializer
    organization_lookup = 'organization_id'


class BranchViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = Branch.objects.all()
    serializer_class = BranchSerializer


class OrganizationSettingViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = OrganizationSetting.objects.all()
    serializer_class = OrganizationSettingSerializer
