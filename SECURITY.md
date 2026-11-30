# Security

## Report a vulnerability

Report it privately through this repository's **Security** tab: choose **Report a vulnerability**. Please don't open a public Issue or PR.

Say which version or commit you tested, what an attacker could do, and how to reproduce it. Use synthesized audio and fake keys. Don't include real credentials, recordings or anyone's private data.

Streusel is maintained by one person, so there is no guaranteed response time.

## Supported versions

Fixes land on `develop` and ship in the next release. Older releases don't get separate fixes.

## Scope

Streusel runs on the operator's own machine, on `127.0.0.1`, with no login. Anyone who can reach that port can use it, and that is by design. Exposing it to a network or the internet isn't supported.

Reports we especially want:

- pattern code escaping the [player sandbox](docs/system-docs/engineering/player-sandbox.md);
- a website or another machine reaching a default install;
- the AI key reaching the browser, logs or the worker;
- uploaded audio outliving its job, or private content appearing in logs;
- a way to read or write files outside Streusel's own folders.
