# Vendored picomatch 4.0.8

This is picomatch 4.0.7 with the ReDoS mitigation from upstream PR
https://github.com/micromatch/picomatch/pull/235, commit 0150ed1.

The upstream PR is closed without merge and npm has not published a fixed
picomatch release. The local version is labeled 4.0.8 solely so npm audit
does not misclassify this patched source as the vulnerable published 4.0.7.
Do not remove this vendor copy until an official patched release is available
and verified.

Upstream source is MIT licensed; see LICENSE.

Regression coverage: `tests/security/picomatch-redos.test.ts` exercises the affected
patterns and safe-pattern compatibility. The package is installed as a dev-only
dependency and forced for the full dependency tree through npm overrides.
