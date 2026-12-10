import { useEffect, useState } from 'react';
import { creatorWaiting, readCreator, saveCreator, useCreator } from '../data/creator';
import { isStaff } from '../data/creatorBackend';
import { dataSource } from '../data/dataSource';
import type { CreatorStanding } from '../types/creator';
import { ProgramCard } from '../components/creator/ProgramCard';
import { StaffPanel } from '../components/creator/StaffPanel';
import { ViewAsRow } from '../components/creator/ViewAsRow';
import { YourServers } from '../components/creator/YourServers';

/** Create — the creator program's one page: what it takes and the way in, the creator's servers, and, for staff, the review queue and the launch tool. */
export default function Create({ onOpenServer }: { onOpenServer: (id: string) => void }) {
  const doc = useCreator();
  const staff = isStaff(doc.view);
  const [standing, setStanding] = useState<CreatorStanding | null>(null);
  useEffect(() => {
    let live = true;
    void dataSource.creatorBackend.standing().then((s) => {
      if (live) setStanding(s);
    });
    // opening the page is looking: nothing waits after it
    if (creatorWaiting(doc, staff)) saveCreator({ ...readCreator(), seenAt: new Date().toISOString() });
    return () => {
      live = false;
    };
  }, [doc, staff]);
  return (
    <div className="vm-page vm-page-create">
      <header className="vm-page-head">
        <h1>Create</h1>
        <span className="vm-page-sub">Run your own server on ViceM</span>
      </header>
      {standing?.isCreator ? <YourServers standing={standing} onOpenServer={onOpenServer} /> : standing ? <ProgramCard standing={standing} /> : null}
      {staff && <StaffPanel />}
      {import.meta.env.DEV && <ViewAsRow view={doc.view} />}
    </div>
  );
}
