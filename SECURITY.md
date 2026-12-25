# Security

Please do not open a public issue for a vulnerability.
Use **Security → Report a vulnerability** on the GitHub repository page. English or Korean is fine.

취약점은 공개 이슈로 올리지 말고 저장소의 **Security → Report a vulnerability**로 알려 주세요.

Only the latest `main` is supported. Useful reports include: a way for an agent to run commands or change files that the defaults should block, a way to get past the launcher's permission-file check, or project files that make Agent HQ run a program.

Known limits, which are not vulnerabilities by themselves: allow and deny lists are not a sandbox, Claude team members have no OS sandbox, and bypass mode removes the tool limits. See [permissions](.hc/docs/permissions.md) (Korean).
