from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("laboratory", "0002_private_item_photos")]

    operations = [
        migrations.AddField(
            model_name="item", name="public_description",
            field=models.TextField(blank=True, help_text="Texto aprovado pelo administrador, separado da descrição interna.", verbose_name="descrição pública revisada"),
        ),
        migrations.AddField(
            model_name="item", name="public_report",
            field=models.TextField(blank=True, help_text="Não incluir nome, contato ou dados pessoais do doador.", verbose_name="resumo técnico público revisado"),
        ),
    ]
