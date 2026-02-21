# DAO Sortition — ETHDenver 2026

Verifiable, tamper-proof committee selection using zero-knowledge proofs.
A Rust zkVM guest runs the sortition draw off-chain; the result is settled on Base Sepolia by a Solidity contract that verifies the RISC Zero proof.

---

## Stack

| Layer | Technology |
|---|---|
| ZK prover | [RISC Zero](https://risczero.com) zkVM v3.0.5 (Rust guest) |
| Settlement chain | Base Sepolia (chain ID 84532) |
| Smart contracts | Foundry — [Scaffold-ETH 2](https://scaffoldeth.io) monorepo |
| Frontend | Next.js 15, Wagmi, Viem, daisyUI |

---

## Deployed contract

**CommitteeDraw** — [`0x42f8587fb4DaF86ca7eB29feD27189859591eB36`](https://sepolia.basescan.org/address/0x42f8587fb4DaF86ca7eB29feD27189859591eB36)
Block 37,939,164 · Base Sepolia

---

## How it works

```
Candidate list (off-chain)
        │
        ▼
  Rust zkVM guest          ← RISC Zero v3.0.5
  (sortition algorithm)
        │
        ├─ JOURNAL_HEX  ← ABI-encoded winners + seed + requestId
        └─ SEAL_HEX     ← Groth16 SNARK seal
              │
              ▼
  CommitteeDraw.settleDraw(journal, seal)
        │
        ├─ IRiscZeroVerifier.verify(seal, imageId, sha256(journal))
        └─ emit DrawSettled(requestId, winners)
```

> **Demo note:** `verifier.verify()` is currently commented out in `settleDraw` while the Serde ↔ ABI encoding alignment between the Rust host and Solidity is finalised. The proof is verified locally by the Rust host before submission.

---

## Quickstart

### Prerequisites

- [Node.js](https://nodejs.org) >= v20.18.3
- [Yarn](https://yarnpkg.com) v3
- [Foundry](https://getfoundry.sh) >= 1.4.0 (`foundryup` to update)
- [Rust + RISC Zero toolchain](https://dev.risczero.com/api/zkvm/install)

### Install & run

```bash
yarn install
yarn start          # Next.js dev server → http://localhost:3000
```

### Deploy contracts

```bash
# Fill in packages/foundry/.env
cp packages/foundry/.env.example packages/foundry/.env
# Set DEPLOYER_PRIVATE_KEY, ALCHEMY_API_KEY, ETHERSCAN_API_KEY

cd packages/foundry
set -a && source .env && set +a
forge script script/Deploy.s.sol --rpc-url baseSepolia --broadcast --ffi --non-interactive
node scripts-js/generateTsAbis.js
```

### Proof bridge (auto-fill UI from Rust prover)

```bash
# In one terminal — run the zkVM prover
cd ../zkvm && cargo run --release --bin host

# In another terminal — watch for new proofs and copy to public/
yarn proof:watch
```

The watcher copies `host/target/release/proof_output.json` → `packages/nextjs/public/proof_metadata.json`.
The dashboard auto-fills the Journal Hex and Seal Hex fields on the next page load.

---

## Project structure

```
/
├── CLAUDE.md                          # Architecture rules for AI agents
├── packages/
│   ├── foundry/
│   │   ├── contracts/
│   │   │   └── CommitteeDraw.sol      # Main contract
│   │   ├── script/
│   │   │   └── DeployCommitteeDraw.s.sol
│   │   ├── lib/
│   │   │   └── risc0-ethereum/        # v3.0.1 — IRiscZeroVerifier
│   │   └── test/
│   └── nextjs/
│       ├── app/page.tsx               # Sortition dashboard
│       └── contracts/
│           └── deployedContracts.ts   # Auto-generated ABI + address
└── scripts/
    └── watch-proof.js                 # Proof bridge watcher
```

---

## Dashboard

Three sections, one flow:

1. **Candidate Pool** — add Ethereum addresses as sortition candidates (off-chain input to the zkVM)
2. **ZK Proving Interface** — open a draw request on-chain, paste `JOURNAL_HEX` + `SEAL_HEX` from the Rust prover, submit proof; journal is decoded client-side before the transaction so winners are visible before gas is spent
3. **Committee Reveal** — animated reveal of committee members from the `DrawSettled` event log, with a link to the Basescan transaction

---

## Environment variables

`packages/foundry/.env` (gitignored):

```bash
ALCHEMY_API_KEY=
ETHERSCAN_API_KEY=          # BaseScan API key
DEPLOYER_PRIVATE_KEY=       # 0x-prefixed private key
IMAGE_ID=0x000...           # keccak256 of compiled guest ELF (set after cargo build)
```

---

## Built at ETHDenver 2026
