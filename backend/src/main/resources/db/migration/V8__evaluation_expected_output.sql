ALTER TABLE prompt_test_case ADD COLUMN expected_output TEXT;
ALTER TABLE prompt_evaluation ADD COLUMN expected_output TEXT;

UPDATE prompt_test_case
SET expected_output = '1. Befund / Anamnese;2. Behandlung / Massnahmen;4. Empfehlung / naechste Schritte'
WHERE test_key IN ('KNIE_SCHMERZ', 'RUECKEN_AKUT', 'SCHULTER_FOLGE');
