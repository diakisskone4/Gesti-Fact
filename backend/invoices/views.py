from datetime import date

from django.db import transaction
from django.db.models import Count, F, Q, Sum
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import generics, viewsets
from rest_framework.decorators import action
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Client, Company, Invoice, Product, StockMovement
from .pdf import render_invoice_pdf
from .serializers import (
    ClientSerializer, CompanySerializer, InvoiceListSerializer, InvoiceSerializer,
    ProductSerializer, StockMovementSerializer,
)
from .utils import amount_in_words


def get_company(user):
    company, _ = Company.objects.get_or_create(
        owner=user, defaults={"email": user.email, "phone": user.phone}
    )
    return company


class CompanyView(generics.RetrieveUpdateAPIView):
    serializer_class = CompanySerializer
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_object(self):
        return get_company(self.request.user)


class ClientViewSet(viewsets.ModelViewSet):
    serializer_class = ClientSerializer

    def get_queryset(self):
        qs = Client.objects.filter(owner=self.request.user).annotate(invoice_count=Count("invoices"))
        search = self.request.query_params.get("search")
        if search:
            qs = qs.filter(Q(name__icontains=search) | Q(email__icontains=search) | Q(phone__icontains=search))
        return qs

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)


class InvoiceViewSet(viewsets.ModelViewSet):
    def get_serializer_class(self):
        return InvoiceListSerializer if self.action == "list" else InvoiceSerializer

    def get_queryset(self):
        qs = Invoice.objects.filter(owner=self.request.user).select_related("owner__company")
        params = self.request.query_params
        if params.get("search"):
            s = params["search"]
            qs = qs.filter(Q(number__icontains=s) | Q(client_name__icontains=s))
        if params.get("status"):
            qs = qs.filter(status=params["status"])
        if self.action != "list":
            qs = qs.prefetch_related("items")
        return qs

    def perform_create(self, serializer):
        get_company(self.request.user)
        serializer.save(owner=self.request.user)

    @action(detail=True, methods=["get"])
    def pdf(self, request, pk=None):
        invoice = get_object_or_404(self.get_queryset().prefetch_related("items"), pk=pk)
        content = render_invoice_pdf(invoice, get_company(request.user))
        disposition = "attachment" if request.query_params.get("download") == "1" else "inline"
        response = HttpResponse(content, content_type="application/pdf")
        response["Content-Disposition"] = f'{disposition}; filename="Facture-{invoice.number}.pdf"'
        return response

    @action(detail=False, methods=["get"])
    def stats(self, request):
        qs = Invoice.objects.filter(owner=request.user).exclude(status=Invoice.Status.CANCELLED)
        today = date.today()
        month = qs.filter(date__year=today.year, date__month=today.month)
        return Response({
            "count": qs.count(),
            "total_ttc": qs.aggregate(s=Sum("total_ttc"))["s"] or 0,
            "month_count": month.count(),
            "month_total": month.aggregate(s=Sum("total_ttc"))["s"] or 0,
            "paid_total": qs.filter(status=Invoice.Status.PAID).aggregate(s=Sum("total_ttc"))["s"] or 0,
            "unpaid_total": qs.filter(status=Invoice.Status.ISSUED).aggregate(s=Sum("total_ttc"))["s"] or 0,
            "clients": Client.objects.filter(owner=request.user).count(),
            "recent": InvoiceListSerializer(qs[:5], many=True).data,
        })


class AmountInWordsView(APIView):
    """Aperçu en direct du montant en lettres pendant la saisie."""

    def get(self, request):
        try:
            amount = request.query_params.get("amount", "0")
            currency = get_company(request.user).currency_name
            return Response({"words": amount_in_words(amount, currency)})
        except Exception:
            return Response({"words": ""})


# ---------------------------------------------------------------------------
# Gestion de stock
# ---------------------------------------------------------------------------


class StockPagination(PageNumberPagination):
    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 1000


class ProductViewSet(viewsets.ModelViewSet):
    serializer_class = ProductSerializer
    pagination_class = StockPagination

    def get_queryset(self):
        qs = Product.objects.filter(owner=self.request.user).annotate(movement_count=Count("movements")).order_by("name")
        params = self.request.query_params
        if params.get("search"):
            s = params["search"]
            qs = qs.filter(Q(name__icontains=s) | Q(reference__icontains=s) | Q(category__icontains=s))
        if params.get("low") == "1":
            qs = qs.filter(quantity__lte=F("alert_threshold"))
        return qs

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)

    @action(detail=False, methods=["get"])
    def stats(self, request):
        products = Product.objects.filter(owner=request.user)
        movements = StockMovement.objects.filter(owner=request.user)
        today = date.today()
        month = movements.filter(date__year=today.year, date__month=today.month)
        value = sum((p.quantity * p.purchase_price for p in products), 0)
        return Response({
            "products": products.count(),
            "low": products.filter(quantity__lte=F("alert_threshold")).count(),
            "stock_value": value,
            "month_in": month.filter(kind=StockMovement.Kind.IN).count(),
            "month_out": month.filter(kind=StockMovement.Kind.OUT).count(),
        })


class StockMovementViewSet(viewsets.ModelViewSet):
    serializer_class = StockMovementSerializer
    pagination_class = StockPagination

    def get_queryset(self):
        qs = StockMovement.objects.filter(owner=self.request.user).select_related("product")
        params = self.request.query_params
        if params.get("product"):
            qs = qs.filter(product_id=params["product"])
        if params.get("kind") in ("in", "out"):
            qs = qs.filter(kind=params["kind"])
        if params.get("search"):
            s = params["search"]
            qs = qs.filter(Q(product__name__icontains=s) | Q(note__icontains=s))
        return qs

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)

    @transaction.atomic
    def perform_destroy(self, instance):
        product = instance.product
        instance.delete()
        StockMovementSerializer._refresh_stock([product])
