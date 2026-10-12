# Cog-Prompt repair verification

Verified on 2026-10-12 against the active local installation and this source bundle.

- Seven Python adapter tests passed. They cover model selection, loopback-only requests, CPU configuration, bounded deadlines, malformed or truncated responses, and failure without fallback.
- Seven Node workflow tests passed. They cover approval, refusal, EOF, generator failures, wrapper settings, child deadlines, and actual terminal interaction.
- Node and shell syntax checks passed. The installer was exercised three times with temporary installation paths, including spaces; installed script bytes matched the source.
- A live CPU draft with the default `custome-fable:latest` completed in 96 seconds. Refusing authorization exited cleanly without saving or executing work. A second live draft reached the authorization question. The final proxy and HTTP-deadline changes were verified through adapter tests, not another full live generation.
- An independent reviewer found no blocking code defects after revisions.

Scope limits: this bundle requires an existing Cognitive AI CLI and local Ollama. It does not include the compiled core CLI or model weights. The unrelated installed core CLI's existing operator-loop tests failed with empty output; its npm test launcher also points to a missing file. Those failures are outside these repaired scripts. No Kalshi trading code, service, STOP flag, or order was changed.

World Brain code-and-test submission was attempted after tests passed. Its static-analysis gate rejected environment configuration flowing into an outbound request as potential credential exfiltration. The adapter restricts the destination to loopback and disables environment proxies; the contribution remains rejected. The verified Ollama documentation note was accepted as artifact `24476ae6-b089-4279-a583-373b2da37c28`.

Self-rating: 9/10. The remaining gap is the separate broken core CLI test harness. The repaired drafting and authorization workflow has deterministic regression coverage and live generation evidence.
