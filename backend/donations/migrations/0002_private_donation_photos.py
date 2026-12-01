import donations.storage
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("donations", "0001_initial")]

    operations = [
        migrations.AlterField(
            model_name="donationphoto",
            name="image",
            field=models.ImageField(
                storage=donations.storage.DonationPhotoStorage(),
                upload_to="donations/%Y/%m/",
                verbose_name="foto",
            ),
        ),
    ]
