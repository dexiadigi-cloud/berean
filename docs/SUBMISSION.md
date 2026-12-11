# Submission runbook

Deadline: **Tuesday, Dec 15, 2026, 11:59 p.m. PT**. Internal target:
**Sunday, Dec 13, 2 p.m.** so there is room to fix anything.

## Eligibility

- 18+ and in an eligible country (US is eligible; excluded regions include
  Quebec, Italy, Brazil and sanctioned regions).
- Team of any size - this is a solo entry (Jeremiah Lee / Dexia Digi).
- Up to three projects per person; we are entering one.

## Categories we are aiming at

- **Grand Prize** - best overall
- **Best Document Intelligence** - the strongest fit (Harmony + Chronicle)
- **Most Viral** - depends on the launch post

We are not entering Best Agent Workflow (on purpose) and the app is not a
repository-scale coding tool, so Best Coding Application is a stretch.

## Entry form fields

- First name / Last name: Jeremiah Lee
- Email: use the account that will receive prize mail
- Country of residence: United States
- Project name: **Berean**
- Short description (max 500 chars) - draft below
- Public repo: https://github.com/dexiadigi-cloud/berean
- X post: paste the URL after posting
- Agree to the Official Rules

### Short description draft

> Berean is a whole-corpus Scripture workbench. Instead of retrieving chunks,
> it gives SubQ Savant an entire corpus in one request: all four Gospels for a
> cited 100-event harmony, five years of a diary for cross-year theme arcs and
> a prayer ledger, and a world bible plus the whole canon for canon-checked
> fiction. Every citation is verified, audited by a second Savant pass, and a
> failed pass never replaces the one on screen. Demo passes are precomputed,
> so the site runs with no key and no cost.

(Trim if the form counts closer to 500 - remove the last sentence first.)

## Pre-submit checklist

- [ ] Repo is public
- [ ] README says how Savant was used (it does)
- [ ] Demo URL loads: https://dexiadigi-cloud.github.io/berean/
- [ ] `npm test` passes
- [ ] `npm run build` passes
- [ ] No API key, `.env` or corpus dump committed
- [ ] X post is live with video, repo + demo links, tag and both hashtags
- [ ] Entry form submitted with the post URL
- [ ] Screenshot the confirmation

## Final QA commands

```bash
npm run qa       # tests + harmony/citation/coverage checks + chronicle + forge + build
git status       # should be clean
```
