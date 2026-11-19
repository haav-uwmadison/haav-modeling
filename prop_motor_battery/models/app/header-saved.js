"use client";

import { SavedSims } from "@/app/ui";
import { snapshot, load } from "@/lib/store";

export default function HeaderSaved() {
  return <SavedSims storageKey="haav-sim:setups" snapshot={snapshot} onLoad={load} compact />;
}
