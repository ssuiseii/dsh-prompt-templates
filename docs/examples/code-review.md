---
name: code-review
description: Review a repository change or area with a stated focus
---

Review [repository] with this focus: [focus].

Read the change and the code it touches before judging it. Report defects in order of severity: correctness and safety first, then missing tests for the behavior that changed, then maintainability issues that will cause a concrete future cost. For each point, name the file and line, explain the failure it allows, and suggest the smallest fix. Confirm each claim against the code instead of inferring it from names or comments, and say explicitly when a suspected problem turned out to be handled elsewhere.
