from django.db import migrations

# RN16 / RNF08: movimentações de pontos não podem ser alteradas nem removidas.
# O trigger protege inclusive contra QuerySet.update(), delete() em massa e SQL direto.
CREATE_TRIGGER = """
CREATE OR REPLACE FUNCTION wallet_pointtransaction_immutable()
RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Movimentações de pontos não podem ser alteradas ou removidas (RN16).';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER wallet_pointtransaction_immutable
    BEFORE UPDATE OR DELETE ON wallet_pointtransaction
    FOR EACH ROW EXECUTE FUNCTION wallet_pointtransaction_immutable();
"""

DROP_TRIGGER = """
DROP TRIGGER IF EXISTS wallet_pointtransaction_immutable ON wallet_pointtransaction;
DROP FUNCTION IF EXISTS wallet_pointtransaction_immutable();
"""


class Migration(migrations.Migration):

    dependencies = [
        ("wallet", "0001_initial"),
    ]

    operations = [
        migrations.RunSQL(sql=CREATE_TRIGGER, reverse_sql=DROP_TRIGGER),
    ]
