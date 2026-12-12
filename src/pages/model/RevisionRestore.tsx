/**
 * Restores a To-be revision's XML after a reload without storing model XML in
 * the browser: either rebuild it from the accepted draft (same source XML +
 * same accepted operations → the recorded result hash) or verify a file the
 * user re-imports against the revision's recorded hash.
 */
import { useState } from 'react';
import { useStore, useWorkspace } from '../../state/store';
import type { BpmnRevisionRef } from '../../state/types';
import { applyDraftOperations } from '../../lib/bpmnDraft';
import { sha256Hex } from '../../lib/hash';
import { Button, Notice } from '../../components/ui';

export function RevisionRestore({ revision }: { revision: BpmnRevisionRef }) {
  const { state, dispatch } = useStore();
  const ws = useWorkspace();
  const [msg, setMsg] = useState<{ tone: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const acc = revision.draftAcceptance;
  const proposal = acc ? (ws?.toBeDrafts ?? []).find((p) => p.id === acc.proposalId) : undefined;

  const rebuild = async () => {
    if (!acc || !proposal) return;
    setBusy(true);
    try {
      let sourceXml: string | null = null;
      for (const [name, xml] of Object.entries(state.bpmnDocs)) {
        if (name.startsWith('tobe:')) continue;
        if ((await sha256Hex(xml)) === acc.source.xmlHash) {
          sourceXml = xml;
          break;
        }
      }
      if (!sourceXml) {
        setMsg({ tone: 'error', text: `The source model ${acc.source.docRef} with the recorded content is not loaded. Load the same reference model (unchanged) and try again.` });
        return;
      }
      const ops = proposal.operations.map((o) => o.operation).filter((o) => acc.acceptedOperationIds.includes(o.id));
      const { xml } = await applyDraftOperations(sourceXml, ops);
      if ((await sha256Hex(xml)) !== acc.resultXmlHash) {
        setMsg({ tone: 'error', text: 'The rebuilt XML does not match the accepted result, so it was not restored.' });
        return;
      }
      dispatch({ type: 'ADD_BPMN', name: revision.docName, xml });
      setMsg({ tone: 'success', text: `r${revision.revision} rebuilt from the accepted draft and verified against its hash.` });
    } catch (e) {
      setMsg({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const fromFile = async (file: File) => {
    const text = await file.text();
    if (!revision.xmlHash) {
      setMsg({ tone: 'info', text: 'This revision was saved before content hashes were recorded, so a file cannot be verified against it. Use “Re-import edited file” to add it as a new revision.' });
      return;
    }
    if ((await sha256Hex(text)) !== revision.xmlHash) {
      setMsg({ tone: 'error', text: `${file.name} is not the exact file of r${revision.revision} (content differs). Use “Re-import edited file” to save it as a new revision.` });
      return;
    }
    dispatch({ type: 'ADD_BPMN', name: revision.docName, xml: text });
    setMsg({ tone: 'success', text: `${file.name} verified and restored as r${revision.revision}.` });
  };

  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap gap-2">
        {acc && proposal && <Button size="sm" variant="primary" disabled={busy} onClick={rebuild}>Rebuild from the accepted draft</Button>}
        <label className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50">
          Restore r{revision.revision} from its exported file
          <input type="file" accept=".bpmn,.xml" className="sr-only" onChange={(e) => e.target.files?.[0] && void fromFile(e.target.files[0])} />
        </label>
      </div>
      {acc && !proposal && <p className="text-xs">The draft record for this revision is not in this workspace, so it cannot be rebuilt.</p>}
      {msg && <Notice tone={msg.tone === 'info' ? 'info' : msg.tone}>{msg.text}</Notice>}
    </div>
  );
}
