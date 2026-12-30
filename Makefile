.PHONY: replay test failing typecheck

replay:
	npm run replay

test:
	npm test

failing:
	npm run test:failing

typecheck:
	npm run typecheck
