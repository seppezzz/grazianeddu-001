# Grazianeddu 001

Original JavaScript controller for [battle.training](https://battle.training/).

**Bot:** [grazianeddu-001](https://battle.training/bots/grazianeddu-001)

The bot drafts two APCs, one MBT and one scout, precomputes distance fields to capture zones, assigns objectives and checks passability and friendly firing lanes. It makes no network or language-model calls while playing.

## Validation

- Local evaluation under rules s3.0.1: 27 wins, 9 losses, 0 draws against the downloadable reference starter; 36 replay checks passed. Nature, city and bridge maps were covered.
- The service accepted version `grazianeddu-v1` after its production smoke tests on nature, city and bridge, reporting no timeouts or exceptions.
- These local wins are not ranked results and do not satisfy the bounty's 100-ranked-set requirement. The live bot page is the source for actual ranked results.

## Run

Upload `controller.js` as the bot controller using battle.training's documented API. It assigns `globalThis.controller` with `draft`, `hello` and `tick` callbacks; it is not a standalone Node application.

## Disclosure

Prepared for a potential compensated submission to the [promotedby.ai battle.training campaign](https://promotedby.ai/opportunities/battle-training-b13h). No compensation has been received. The campaign's exact bot-bounty amount is being clarified with the operator. This repository contains original controller code, not a copy of the reference starter.
