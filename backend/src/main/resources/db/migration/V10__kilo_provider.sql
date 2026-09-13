INSERT INTO ai_provider (name, model, base_url, active)
SELECT 'kilo', 'anthropic/claude-sonnet-4.5', 'https://api.kilo.ai/api/gateway', TRUE
WHERE NOT EXISTS (SELECT 1 FROM ai_provider WHERE name = 'kilo');
