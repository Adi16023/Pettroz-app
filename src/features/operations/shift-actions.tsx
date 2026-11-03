import React, { useState } from "react";
import { Alert } from "react-native";
import { useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import type { Shift } from "../../core/types";
import { Section, Label, Field, Picker, Button, ErrorNotice, Row } from "../../ui";
import { managers, useFeedback } from "./common";
import { buildReviewPayload, type ShiftReviewAction } from "./shift-payload";

type ReviewShift = Shift & { investigation?: string; investigationNote?: string; unlockReason?: string };
export function ShiftActions({ shift, dsrLocked, dirty, onComplete, onDirty, onBusy }: { shift: ReviewShift; dsrLocked: boolean; dirty: boolean; onComplete: () => void; onDirty: () => void; onBusy: (busy: boolean) => void }) {
  const user = useSession(s => s.user);
  const write = useWrite();
  const feedback = useFeedback();
  const [investigation, setInvestigation] = useState(shift.investigation ?? "open");
  const [note, setNote] = useState(shift.investigationNote ?? "");
  const [reason, setReason] = useState("");
  const force = user?.role === "owner" || user?.role === "super_admin";
  const disabled = dirty || dsrLocked || write.busy;
  async function act(action: ShiftReviewAction) {
    try {
      if (!managers(user)) throw new Error("Shift review stays with management.");
      if (disabled) throw new Error(dsrLocked ? "Unlock the DSR before reviewing this closed shift." : "Save the current shift entry first.");
      if (action === "reopen" && !force) throw new Error("Only the dealer can force-reopen a shift.");
      const body = buildReviewPayload(action, user!.id, reason, investigation, note);
      onBusy(true);
      await write.save(`/api/shifts/${shift.id}`, body, "PATCH");
      onComplete();
    } catch (error) { feedback.fail(error); }
    finally { onBusy(false); }
  }
  if (!managers(user)) return null;
  return <Section title="Review & investigation">
    <ErrorNotice message={feedback.error ?? write.error} />
    <Label>Approval: {shift.approvedBy ? "Approved" : "Not approved"} · Investigation: {shift.investigation || "None"}</Label>
    {shift.investigationNote && <Label>{shift.investigationNote}</Label>}
    {shift.unlockReason && <Label>Previous reopening reason: {shift.unlockReason}</Label>}
    {dsrLocked && <Label muted>Unlock the day DSR before approval, return or investigation changes.</Label>}
    {dirty && <Label muted>Save the entry before reviewing the shift.</Label>}
    {shift.status === "closed" && !shift.approvedBy && <Row>
      <Button title="Approve shift" disabled={disabled} busy={write.busy} onPress={() => Alert.alert("Approve shift?", "Confirm the declared cash and posted figures are checked.", [{ text: "Cancel", style: "cancel" }, { text: "Approve", onPress: () => { void act("approve"); } }])} />
      <Button title="Return for correction" variant="secondary" disabled={disabled} busy={write.busy} onPress={() => Alert.alert("Return shift?", "The shift status will become open.", [{ text: "Cancel", style: "cancel" }, { text: "Return", onPress: () => { void act("return"); } }])} />
    </Row>}
    <Picker label="Investigation status" value={investigation} options={[{ value: "open", label: "Open" }, { value: "proof_requested", label: "Proof requested" }, { value: "resolved", label: "Resolved" }]} disabled={disabled} onChange={value => { setInvestigation(value); onDirty(); }} />
    <Field label="Investigation note" value={note} multiline editable={!disabled} onChangeText={value => { setNote(value); onDirty(); }} />
    <Button title="Save investigation" variant="secondary" disabled={disabled} busy={write.busy} onPress={() => { void act("investigate"); }} />
    {shift.status === "closed" && force && <>
      <Field label="Reason to force-reopen (required)" value={reason} multiline editable={!disabled} onChangeText={value => { setReason(value); onDirty(); }} />
      {shift.approvedBy && <Label muted>The server preserves the approval stamp when reopening. Management can correct figures, but staff access remains blocked by that stamp.</Label>}
      <Button title="Force-reopen shift" variant="danger" disabled={disabled} busy={write.busy} onPress={() => Alert.alert("Force-reopen shift?", "A reason will be recorded. This does not unlock a locked DSR.", [{ text: "Cancel", style: "cancel" }, { text: "Reopen", style: "destructive", onPress: () => { void act("reopen"); } }])} />
    </>}
  </Section>;
}
