"use client";

import { Button, Modal } from "@heroui/react";
import type { ClientMessage } from "./types";

interface MessageInfoModalProps {
  message: ClientMessage | null;
  onClose: () => void;
}

export function MessageInfoModal({ message, onClose }: MessageInfoModalProps) {
  const isOpen = Boolean(message);

  return (
    <Modal.Backdrop
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      isDismissable
    >
      <Modal.Container placement="center" size="md">
        <Modal.Dialog>
          <Modal.Header>
            <Modal.Heading>Message Info</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="space-y-4 text-sm">
            {message && (
              <>
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--cairn-border)] p-3">
                  <div>
                    <p className="text-xs text-[var(--cairn-text-muted)]">Route taken</p>
                    <p className="font-medium">{message.routeTaken ?? "rag_single_call"}</p>
                  </div>
                  <div>
                    <p className="text-xs text-[var(--cairn-text-muted)]">Verification</p>
                    <p className="font-medium capitalize">
                      {message.verifierStatus ?? "pass"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[var(--cairn-text-muted)]">Tokens</p>
                    <p className="font-medium">
                      {message.tokensUsed
                        ? `${message.tokensUsed.totalTokens} (${message.tokensUsed.inputTokens} in / ${message.tokensUsed.outputTokens} out)`
                        : "0 (no model call)"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[var(--cairn-text-muted)]">Latency</p>
                    <p className="font-medium">
                      {typeof message.latencyMs === "number"
                        ? `${message.latencyMs} ms`
                        : "—"}
                    </p>
                  </div>
                </div>

                {message.verifierNotes && (
                  <div>
                    <p className="text-xs font-medium text-[var(--cairn-text-muted)]">
                      Check detail
                    </p>
                    <p className="mt-1 text-xs">{message.verifierNotes}</p>
                  </div>
                )}

                <div>
                  <p className="text-xs font-medium text-[var(--cairn-text-muted)]">
                    Cited Knowledge Base Sources
                  </p>
                  {message.sources && message.sources.length > 0 ? (
                    <ul className="mt-2 space-y-2">
                      {message.sources.map((src) => (
                        <li
                          key={src.chunkId}
                          className="rounded-lg border border-[var(--cairn-border)] p-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold">
                              Section {src.section}: {src.title}
                            </span>
                            <span className="text-[11px] text-[var(--cairn-text-muted)]">
                              score {src.score.toFixed(2)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-[var(--cairn-text-muted)]">
                            &ldquo;{src.quote}&rdquo;
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-xs text-[var(--cairn-text-muted)]">
                      No KB passages cited for this message.
                    </p>
                  )}
                </div>
              </>
            )}
          </Modal.Body>
          <Modal.Footer>
            <Button variant="secondary" onPress={onClose}>
              Close
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
