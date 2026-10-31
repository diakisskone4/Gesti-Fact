from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path, re_path

admin.site.site_header = "Gesti-Fact — Administration"
admin.site.site_title = "Gesti-Fact"

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/", include("accounts.urls")),
    path("api/dev/", include("accounts.dev_urls")),
    path("api/", include("invoices.urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

# Mode bureau : Django sert aussi l'interface (expo export) sur la même origine que l'API
if settings.FRONTEND_DIR:
    from .frontend import frontend_view

    urlpatterns += [re_path(r"^(?P<path>.*)$", frontend_view)]
