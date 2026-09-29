-- V20: Add detailed evaluation result columns to prompt_evaluation

ALTER TABLE prompt_evaluation ADD COLUMN missing_inputs TEXT;
ALTER TABLE prompt_evaluation ADD COLUMN unsubstantiated_claims TEXT;
ALTER TABLE prompt_evaluation ADD COLUMN structure_issues TEXT;
ALTER TABLE prompt_evaluation ADD COLUMN evaluation_details TEXT;