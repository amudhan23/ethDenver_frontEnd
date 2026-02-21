# DAO Sortition dApp — Project Architecture

> **ETHDenver** build. Read this file before touching any code.

## Stack

| Layer | Technology |
|---|---|
| ZK prover | Rust guest running on **RISC Zero v3.0.5** (zkVM) |
| Settlement chain | **Base Sepolia** (chain ID 84532) |
| Smart contract framework | **Foundry** (SE2 monorepo, `packages/foundry/`) |
| Frontend | **Next.js 14** (SE2 monorepo, `packages/nextjs/`) |

## Key Outputs from the ZK Backend

The Rust guest program runs the sortition draw off-chain and produces two hex blobs:

- **`$JOURNAL_HEX`** — the public output committed to by the proof (committee members, block seed, epoch).
- **`$SEAL_HEX`** — the RISC Zero STARK/SNARK seal that the on-chain verifier checks.

These are passed to `CommitteeDraw.sol` via the `settle()` call-path.

## Smart Contract: CommitteeDraw

**Location:** `packages/foundry/contracts/CommitteeDraw.sol`
**Deployed (Base Sepolia):** `0xF5822a2b57594eF08AfE5d3331eA196a675204A4`

Key functions:
- `requestDraw()` → opens a `DrawRequest`, emits `DrawRequested(requestId)`
- `settleDraw(bytes journal, bytes seal)` → persists result, emits `DrawSettled(requestId, address[] winners)`

**Demo note:** `verifier.verify()` is currently commented out in `settleDraw` due to v3.0.5
journal-padding incompatibilities. Math is verified locally in the Rust host; the seal is not
checked on-chain for the ETHDenver demo. Do NOT re-enable verification without first resolving
the Serde ↔ ABI encoding mismatch in the Rust guest output.

There is **no `participants` array** on-chain. Candidates are managed client-side and fed to the
Rust zkVM off-chain.

## Verifier Integration

RISC Zero on-chain verifier addresses for Base Sepolia:
- `IRiscZeroVerifier` router: `0x925d8331ddc0a1F0d96E68CF073DFE1d92b69187`
- Reference: https://dev.risczero.com/api/blockchain-integration/contracts/verifier

## Environment Variables (`.env` in `packages/foundry/`)

```
DEPLOYER_PRIVATE_KEY=
ALCHEMY_API_KEY=
ETHERSCAN_API_KEY=          # BaseScan key
RISC_ZERO_VERIFIER=0x925d8331ddc0a1F0d96E68CF073DFE1d92b69187
IMAGE_ID=                   # keccak256 of the compiled guest ELF
```

## Directory Map

```
/
├── CLAUDE.md               ← you are here
├── packages/
│   ├── foundry/
│   │   ├── contracts/
│   │   │   └── CommitteeDraw.sol    ← READ BEFORE ANY UI WORK
│   │   ├── script/
│   │   │   └── DeployCommitteeDraw.s.sol
│   │   └── test/
│   │       └── CommitteeDraw.t.sol
│   └── nextjs/
│       ├── scaffold.config.ts       ← targetNetwork = baseSepolia
│       └── app/
└── AGENTS.md
```

## Rules for AI Agents

1. **Never** propose or write UI components that read from `CommitteeDraw` until `CommitteeDraw.sol` has been read in full.
2. **Never** change `targetNetworks` away from `baseSepolia` without explicit user instruction.
3. Proof verification happens **on-chain**; do not attempt to re-verify the seal in TypeScript.
4. `$JOURNAL_HEX` is ABI-encoded; decode with `abi.decode(journal, (address[], bytes32, uint64))` (subject to change once contract is read).
5. Keep Foundry and RISC Zero imports separate — do not add `risc0-ethereum` as a Foundry submodule without checking the existing `foundry.lock` first.
