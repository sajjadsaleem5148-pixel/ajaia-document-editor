"use client";

import { Loader2, Share2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { documentsApi, type Collaborator } from "@/lib/api/documents";

interface Props {
  docId: string;
  sharedWith: Collaborator[];
  onChange: (next: Collaborator[]) => void;
}

/** Owner-only: share by email with an existing account, list and revoke editors. */
export function ShareDialog({ docId, sharedWith, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);

  async function share(e: React.FormEvent) {
    e.preventDefault();
    const target = email.trim();
    if (!target) return;
    setError(null);
    setSharing(true);
    try {
      const doc = await documentsApi.share(docId, target);
      onChange(doc.sharedWith);
      setEmail("");
      toast.success(`Shared with ${target.toLowerCase()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sharing failed.");
    } finally {
      setSharing(false);
    }
  }

  async function revoke(person: Collaborator) {
    setRevoking(person.uid);
    try {
      const doc = await documentsApi.revoke(docId, person.uid);
      onChange(doc.sharedWith);
      toast.success(`Removed ${person.email}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't remove access.");
    } finally {
      setRevoking(null);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm">
          <Share2 aria-hidden /> Share
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share document</DialogTitle>
          <DialogDescription>
            People you share with can read and edit. Only you can share, remove access or delete.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={share} className="space-y-2">
          <Label htmlFor="share-email">Email address</Label>
          <div className="flex gap-2">
            <Input
              id="share-email"
              type="email"
              placeholder="teammate@ajaia.test"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError(null);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "share-error" : undefined}
              autoComplete="off"
              required
            />
            <Button type="submit" disabled={sharing || !email.trim()}>
              {sharing && <Loader2 className="animate-spin" aria-hidden />}
              Share
            </Button>
          </div>
          {error && (
            <p id="share-error" role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </form>

        <div>
          <h3 className="mb-2 text-sm font-medium">People with access</h3>
          {sharedWith.length === 0 ? (
            <p className="text-sm text-muted-foreground">Only you can open this document.</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {sharedWith.map((p) => (
                <li key={p.uid} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span className="min-w-0 truncate">
                    {p.displayName && <span className="font-medium">{p.displayName} </span>}
                    <span className="text-muted-foreground">{p.email}</span>
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove access for ${p.email}`}
                    disabled={revoking === p.uid}
                    onClick={() => void revoke(p)}
                  >
                    {revoking === p.uid ? <Loader2 className="animate-spin" aria-hidden /> : <X aria-hidden />}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
