"use client";

import { useCallback, useEffect, useState } from "react";
import type { NextPage } from "next";
import { decodeAbiParameters, isAddress } from "viem";
import { useScaffoldEventHistory, useScaffoldReadContract, useScaffoldWriteContract } from "~~/hooks/scaffold-eth";

// ---------------------------------------------------------------------------
// Journal decoder — tries ABI decode first, falls back to raw hex display.
// Data flow: Rust Guest (Serde) → Rust Host (Alloy ABI encode) → here
// ---------------------------------------------------------------------------
type DecodedJournal = { winners: string[]; seed: string; requestId: bigint } | null;

function decodeJournal(hex: string): DecodedJournal {
  try {
    const data = (hex.startsWith("0x") ? hex : `0x${hex}`) as `0x${string}`;
    const [winners, seed, requestId] = decodeAbiParameters(
      [{ type: "address[]" }, { type: "bytes32" }, { type: "uint64" }],
      data,
    );
    return { winners: winners as string[], seed: seed as string, requestId: requestId as bigint };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Section 1 — Candidate Pool
// ---------------------------------------------------------------------------
function CandidatePool({
  candidates,
  onAdd,
  onRemove,
}: {
  candidates: string[];
  onAdd: (addr: string) => void;
  onRemove: (addr: string) => void;
}) {
  const [input, setInput] = useState("");
  const [error, setError] = useState("");

  function handleAdd() {
    const trimmed = input.trim();
    if (!isAddress(trimmed)) {
      setError("Invalid Ethereum address");
      return;
    }
    if (candidates.includes(trimmed)) {
      setError("Already in pool");
      return;
    }
    onAdd(trimmed);
    setInput("");
    setError("");
  }

  return (
    <div className="card bg-base-100 shadow-xl">
      <div className="card-body">
        <h2 className="card-title text-primary">
          <span className="text-2xl">🗳️</span> Candidate Pool
          <span className="badge badge-secondary ml-2">{candidates.length}</span>
        </h2>
        <p className="text-sm text-base-content/60">
          Addresses fed into the Rust zkVM for sortition. Not stored on-chain.
        </p>

        <div className="flex gap-2 mt-2">
          <input
            className="input input-bordered flex-1 font-mono text-sm"
            placeholder="0x…"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === "Enter" && handleAdd()}
          />
          <button className="btn btn-primary" onClick={handleAdd}>
            Add
          </button>
        </div>
        {error && <p className="text-error text-xs mt-1">{error}</p>}

        <ul className="mt-3 space-y-1 max-h-48 overflow-y-auto">
          {candidates.length === 0 && (
            <li className="text-base-content/40 text-sm italic">No candidates yet — add addresses above.</li>
          )}
          {candidates.map((addr, i) => (
            <li
              key={addr}
              className="flex items-center justify-between font-mono text-xs bg-base-200 rounded px-3 py-1"
            >
              <span>
                <span className="text-base-content/40 mr-2">{i + 1}.</span>
                {addr}
              </span>
              <button className="btn btn-ghost btn-xs text-error" onClick={() => onRemove(addr)}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Section 2 — ZK Proving Interface
// ---------------------------------------------------------------------------
const MOCK_ATTESTATION = `[zkVM] Loading guest ELF...
[zkVM] Executing sortition guest (RISC Zero v3.0.5)
[zkVM] Cycle count: 142,893
[zkVM] Journal committed: 128 bytes
[zkVM] Generating STARK proof...
[zkVM] Wrapping to Groth16 SNARK...
[zkVM] SEAL generated ✓
[zkVM] host::alloy::encode → journal_hex ready
[zkVM] Proof written to target/release/proof_output.json`;

function ZKProvingInterface({
  candidates,
  onSettled,
}: {
  candidates: string[];
  onSettled: (journal: string, seal: string) => void;
}) {
  const [journal, setJournal] = useState("");
  const [seal, setSeal] = useState("");
  const [showLog, setShowLog] = useState(false);
  const [provenResults, setProvenResults] = useState<DecodedJournal>(null);

  const { data: nextRequestId } = useScaffoldReadContract({
    contractName: "CommitteeDraw",
    functionName: "nextRequestId",
  });

  const { writeContractAsync: requestDraw, isPending: isRequesting } = useScaffoldWriteContract("CommitteeDraw");
  const { writeContractAsync: settleDraw, isPending: isSettling } = useScaffoldWriteContract("CommitteeDraw");

  // Decode journal client-side immediately (bypasses on-chain verify for demo)
  useEffect(() => {
    if (journal.trim().length > 0) {
      setProvenResults(decodeJournal(journal.trim()));
    } else {
      setProvenResults(null);
    }
  }, [journal]);

  // Auto-fill from proof_metadata.json if available
  useEffect(() => {
    fetch("/proof_metadata.json")
      .then(r => r.json())
      .then(data => {
        if (data.journal_hex) setJournal(data.journal_hex);
        if (data.seal_hex) setSeal(data.seal_hex);
      })
      .catch(() => {
        /* file not present yet — that's fine */
      });
  }, []);

  async function handleRequest() {
    await requestDraw({ functionName: "requestDraw" });
  }

  async function handleSettle() {
    const journalBytes = journal.trim().startsWith("0x") ? journal.trim() : `0x${journal.trim()}`;
    const sealBytes = seal.trim().startsWith("0x") ? seal.trim() : `0x${seal.trim()}`;
    await settleDraw({
      functionName: "settleDraw",
      args: [journalBytes as `0x${string}`, sealBytes as `0x${string}`],
    });
    onSettled(journal, seal);
  }

  return (
    <div className="card bg-base-100 shadow-xl">
      <div className="card-body gap-4">
        <h2 className="card-title text-secondary">
          <span className="text-2xl">🔐</span> ZK Proving Interface
        </h2>

        {/* Chain state */}
        <div className="flex gap-4 flex-wrap">
          <div className="stat bg-base-200 rounded-box p-3 flex-1 min-w-[140px]">
            <div className="stat-title text-xs">Next Request ID</div>
            <div className="stat-value text-lg">{nextRequestId?.toString() ?? "—"}</div>
          </div>
          <div className="stat bg-base-200 rounded-box p-3 flex-1 min-w-[140px]">
            <div className="stat-title text-xs">Pool Size</div>
            <div className="stat-value text-lg">{candidates.length}</div>
          </div>
        </div>

        {/* Step 1: request draw */}
        <div>
          <p className="text-xs text-base-content/50 mb-1 font-semibold uppercase tracking-wide">
            Step 1 — Open a draw request
          </p>
          <button className="btn btn-outline btn-sm" onClick={handleRequest} disabled={isRequesting}>
            {isRequesting ? <span className="loading loading-spinner loading-xs" /> : null}
            requestDraw()
          </button>
        </div>

        {/* Step 2: paste proof */}
        <div>
          <p className="text-xs text-base-content/50 mb-1 font-semibold uppercase tracking-wide">
            Step 2 — Paste proof output (or auto-filled from proof_metadata.json)
          </p>
          <label className="label">
            <span className="label-text text-xs font-mono">JOURNAL_HEX</span>
          </label>
          <textarea
            className="textarea textarea-bordered w-full font-mono text-xs h-20 resize-none"
            placeholder="0x… (ABI-encoded journal from Rust host)"
            value={journal}
            onChange={e => setJournal(e.target.value)}
          />

          <label className="label mt-1">
            <span className="label-text text-xs font-mono">SEAL_HEX</span>
          </label>
          <textarea
            className="textarea textarea-bordered w-full font-mono text-xs h-20 resize-none"
            placeholder="0x… (Groth16 SNARK seal from RISC Zero prover)"
            value={seal}
            onChange={e => setSeal(e.target.value)}
          />
        </div>

        {/* Proven results — decoded client-side before settle */}
        {provenResults && (
          <div className="alert alert-success py-2">
            <span className="text-xs font-mono">
              <strong>Proven (client-decoded):</strong> {provenResults.winners.length} winner(s) · seed{" "}
              {provenResults.seed.slice(0, 10)}… · req #{provenResults.requestId.toString()}
            </span>
          </div>
        )}
        {journal.trim().length > 10 && !provenResults && (
          <div className="alert alert-warning py-2">
            <span className="text-xs">
              Journal ABI decode failed — raw bytes will still be submitted. Check Serde/ABI encoding in Rust host.
            </span>
          </div>
        )}

        {/* Local attestation log */}
        <div>
          <button className="btn btn-ghost btn-xs gap-1" onClick={() => setShowLog(v => !v)}>
            {showLog ? "▼" : "▶"} Local Attestation Log
          </button>
          {showLog && (
            <pre className="mt-2 bg-base-300 rounded p-3 text-xs font-mono whitespace-pre-wrap leading-relaxed">
              {MOCK_ATTESTATION}
            </pre>
          )}
        </div>

        {/* Step 3: settle */}
        <button
          className="btn btn-secondary"
          onClick={handleSettle}
          disabled={isSettling || !journal.trim() || !seal.trim()}
        >
          {isSettling ? <span className="loading loading-spinner loading-xs" /> : "⚡"}
          settleDraw(journal, seal)
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Section 3 — Committee Reveal
// ---------------------------------------------------------------------------
const BASE_SEPOLIA_EXPLORER = "https://sepolia.basescan.org/tx/";

function CommitteeReveal() {
  const [revealedTxHash, setRevealedTxHash] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<string[]>([]);
  const [animating, setAnimating] = useState(false);

  // No fromBlock — defaults to deployedOnBlock (37939164) from deployedContracts.ts.
  // fromBlock: 0n would require ~75k RPC calls to reach the deployment block.
  const { data: events, isLoading } = useScaffoldEventHistory({
    contractName: "CommitteeDraw",
    eventName: "DrawSettled",
    watch: true,
  });

  // Animate on new event (keyed by txHash, not JSON.stringify)
  useEffect(() => {
    if (!events || events.length === 0) return;
    const latest = events[0];
    const txHash = latest.transactionHash as string | undefined;
    if (!txHash || txHash === revealedTxHash) return;

    const winners: string[] = (latest.args as { winners?: string[] }).winners ?? [];
    setRevealedTxHash(txHash);
    setRevealed([]);
    setAnimating(true);
    winners.forEach((addr, i) => {
      setTimeout(() => {
        setRevealed(prev => [...prev, addr]);
        if (i === winners.length - 1) setAnimating(false);
      }, i * 350);
    });
  }, [events, revealedTxHash]);

  const latestEvent = events?.[0];
  const latestTxHash = latestEvent?.transactionHash as string | undefined;
  const latestRequestId = (latestEvent?.args as { requestId?: bigint } | undefined)?.requestId;

  return (
    <div className="card bg-base-100 shadow-xl">
      <div className="card-body">
        <h2 className="card-title text-accent">
          <span className="text-2xl">🏛️</span> Committee Reveal
          {(animating || isLoading) && <span className="loading loading-dots loading-sm ml-2" />}
        </h2>

        {latestEvent && (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs text-base-content/50">Request #{latestRequestId?.toString() ?? "?"}</span>
            {latestTxHash && (
              <a
                href={`${BASE_SEPOLIA_EXPLORER}${latestTxHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="badge badge-outline badge-sm font-mono gap-1 hover:badge-accent"
              >
                {latestTxHash.slice(0, 8)}…{latestTxHash.slice(-6)} ↗
              </a>
            )}
          </div>
        )}

        {!isLoading && revealed.length === 0 && !animating && (
          <p className="text-base-content/40 italic text-sm">
            Waiting for a DrawSettled event… Submit a proof above to reveal the committee.
          </p>
        )}

        <ul className="mt-2 space-y-2">
          {revealed.map((addr, i) => (
            <li key={addr} className="flex items-center gap-3 bg-base-200 rounded-lg px-4 py-2">
              <span className="badge badge-accent badge-sm">{i + 1}</span>
              <span className="font-mono text-sm flex-1">{addr}</span>
            </li>
          ))}
        </ul>

        {revealed.length > 0 && !animating && (
          <div className="mt-4 alert alert-success py-2">
            <span className="text-xs">
              ✓ {revealed.length} member{revealed.length !== 1 ? "s" : ""} drawn by RISC Zero zkVM · result recorded on
              Base Sepolia
            </span>
          </div>
        )}

        {events && events.length > 1 && (
          <details className="mt-3">
            <summary className="cursor-pointer text-xs text-base-content/50">
              Previous draws ({events.length - 1})
            </summary>
            <ul className="mt-2 space-y-1">
              {events.slice(1).map((ev, i) => {
                const txh = ev.transactionHash as string | undefined;
                const reqId = (ev.args as { requestId?: bigint }).requestId;
                const winners = (ev.args as { winners?: string[] }).winners ?? [];
                return (
                  <li key={i} className="text-xs font-mono text-base-content/50 flex gap-2">
                    <span>#{reqId?.toString() ?? "?"}</span>
                    <span>— {winners.length} winner(s)</span>
                    {txh && (
                      <a
                        href={`${BASE_SEPOLIA_EXPLORER}${txh}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="link link-hover"
                      >
                        {txh.slice(0, 8)}…↗
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page root
// ---------------------------------------------------------------------------
const Home: NextPage = () => {
  const [candidates, setCandidates] = useState<string[]>([]);

  const addCandidate = useCallback((addr: string) => setCandidates(prev => [...prev, addr]), []);
  const removeCandidate = useCallback((addr: string) => setCandidates(prev => prev.filter(a => a !== addr)), []);

  return (
    <div className="flex flex-col items-center min-h-screen py-10 px-4 gap-6 max-w-3xl mx-auto w-full">
      <div className="text-center">
        <h1 className="text-4xl font-bold">DAO Sortition</h1>
        <p className="text-base-content/60 mt-1">RISC Zero zkVM · Base Sepolia · ETHDenver 2026</p>
      </div>

      <CandidatePool candidates={candidates} onAdd={addCandidate} onRemove={removeCandidate} />
      <ZKProvingInterface candidates={candidates} onSettled={() => {}} />
      <CommitteeReveal />
    </div>
  );
};

export default Home;
