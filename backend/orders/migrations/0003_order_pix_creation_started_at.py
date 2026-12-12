from django.db import migrations, models
from django.utils import timezone


def mark_legacy_pending(apps, schema_editor):
    # A versão anterior pode ter realizado POST sem receber a resposta.
    # Na dúvida, não autorizar outro POST para reservas anteriores ao deploy.
    Order = apps.get_model('orders', 'Order')
    Order.objects.using(schema_editor.connection.alias).filter(
        status='AWAITING_PAYMENT', payments__isnull=True,
    ).update(pix_creation_started_at=timezone.now())

class Migration(migrations.Migration):
    dependencies = [("orders", "0002_order_cancelled_status")]
    operations = [
        migrations.AddField(
            model_name="order",
            name="pix_creation_started_at",
            field=models.DateTimeField("tentativa de criação Pix iniciada em", null=True, blank=True, editable=False),
        ),
        migrations.RunPython(mark_legacy_pending, migrations.RunPython.noop),
    ]
