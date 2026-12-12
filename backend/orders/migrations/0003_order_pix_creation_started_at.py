from django.db import migrations, models

class Migration(migrations.Migration):
    dependencies = [("orders", "0002_order_cancelled_status")]
    operations = [
        migrations.AddField(
            model_name="order",
            name="pix_creation_started_at",
            field=models.DateTimeField("tentativa de criação Pix iniciada em", null=True, blank=True, editable=False),
        ),
    ]
