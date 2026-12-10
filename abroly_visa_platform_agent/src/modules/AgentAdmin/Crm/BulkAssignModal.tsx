import { useEffect, useState } from "react";
import {
    Button, Checkbox, CheckboxGroup, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Select, SelectItem, Spinner, Tab, Tabs,
} from "@heroui/react";
import useApiCallUtils from "@/hooks/useApiCallUtils";

/** What the bulk assignment applies to: picked leads, or every lead matching the inbox filters. */
export type BulkTarget = { uuids: string[] } | { all_matching: true; filters: Record<string, string> };

type Preview = { matched: number; changes: number; unchanged: number; per_member: Record<string, number> };

/**
 * Assign many leads at once: to one person (or nobody), or split evenly between several people
 * (round-robin, handy for an imported batch). Shows how many leads will change before anything happens.
 */
const BulkAssignModal = ({ isOpen, onOpenChange, target, count, team, onAssign }: {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    target: BulkTarget;
    /** leads in the selection, for the title */
    count: number;
    team: any[];
    onAssign: (action: "assign" | "assign_split", value: number | null | number[]) => Promise<boolean>;
}) => {
    const { commonPostAPICall } = useApiCallUtils();
    const [mode, setMode] = useState<"one" | "split">("one");
    const [person, setPerson] = useState("");
    const [members, setMembers] = useState<string[]>([]);
    const [preview, setPreview] = useState<Preview | null>(null);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        setMode("one"); setPerson(""); setMembers([]); setPreview(null);
    }, [isOpen]);

    const action = mode === "one" ? "assign" : "assign_split";
    const value: number | null | number[] | undefined = mode === "one"
        ? (person ? (person === "none" ? null : Number(person)) : undefined)
        : (members.length >= 2 ? members.map(Number) : undefined);

    // ask the server how many leads would change (it checks scope and skips converted leads)
    useEffect(() => {
        if (!isOpen || value === undefined) { setPreview(null); return; }
        let stale = false;
        setLoading(true);
        (async () => {
            const { success, data } = await commonPostAPICall({ ...target, action, value, dry_run: true }, "crm/leads/bulk");
            if (stale) return;
            setPreview(success ? data : null);
            setLoading(false);
        })();
        return () => { stale = true; };
    }, [isOpen, action, JSON.stringify(value), JSON.stringify(target)]); // eslint-disable-line react-hooks/exhaustive-deps

    const nameOf = (id: string) => id === "none" ? "Unassigned" : (team.find((m) => String(m.id) === id)?.username || `#${id}`);

    const submit = async () => {
        if (value === undefined || !preview?.changes) return;
        setSaving(true);
        const ok = await onAssign(action, value);
        setSaving(false);
        if (ok) onOpenChange(false);
    };

    return (
        <Modal isOpen={isOpen} onOpenChange={onOpenChange} size="md" scrollBehavior="inside">
            <ModalContent>
                <ModalHeader>Assign {count} lead{count === 1 ? "" : "s"}</ModalHeader>
                <ModalBody className="gap-4">
                    <Tabs size="sm" fullWidth selectedKey={mode} onSelectionChange={(k) => setMode(k === "split" ? "split" : "one")} aria-label="How to assign">
                        <Tab key="one" title="To one person" />
                        <Tab key="split" title="Split evenly" />
                    </Tabs>
                    {mode === "one" ? (
                        <Select label="Team member" placeholder="Choose who handles these leads" selectedKeys={person ? [person] : []}
                            onChange={(e) => setPerson(e.target.value)}>
                            {[<SelectItem key="none">Unassigned</SelectItem>, ...team.map((m) => <SelectItem key={String(m.id)}>{m.username || `#${m.id}`}</SelectItem>)]}
                        </Select>
                    ) : (
                        <div className="flex flex-col gap-2">
                            <p className="text-sm text-default-500">The leads are shared out in turn, so everyone gets about the same number.</p>
                            <CheckboxGroup aria-label="Team members" value={members} onValueChange={setMembers} className="max-h-56 overflow-y-auto">
                                {team.map((m) => <Checkbox key={m.id} value={String(m.id)}>{m.username || `#${m.id}`}</Checkbox>)}
                            </CheckboxGroup>
                            {members.length === 1 && <p className="text-xs text-warning-600">Pick at least two people to split between.</p>}
                        </div>
                    )}
                    {value !== undefined && (
                        <div className="rounded-medium bg-default-100 p-3 text-sm min-h-12" aria-live="polite">
                            {loading ? <Spinner size="sm" /> : preview ? (
                                <div className="flex flex-col gap-1">
                                    <span className="font-medium">
                                        {preview.changes} lead{preview.changes === 1 ? "" : "s"} will change
                                        {mode === "one" ? ` to ${nameOf(person)}` : ""}.
                                    </span>
                                    {preview.unchanged > 0 && <span className="text-default-500">{preview.unchanged} already with {mode === "one" ? "them" : "their person"} - left as they are.</span>}
                                    {preview.matched < count && <span className="text-default-500">{count - preview.matched} converted or hidden lead(s) are skipped.</span>}
                                    {mode === "split" && preview.changes > 0 && (
                                        <span className="text-default-500">
                                            {Object.entries(preview.per_member).map(([id, n]) => `${nameOf(id)}: ${n}`).join(" · ")}
                                        </span>
                                    )}
                                </div>
                            ) : <span className="text-default-500">Could not check these leads.</span>}
                        </div>
                    )}
                </ModalBody>
                <ModalFooter>
                    <Button variant="flat" onPress={() => onOpenChange(false)}>Cancel</Button>
                    <Button color="primary" isLoading={saving} isDisabled={loading || !preview?.changes} onPress={submit}>
                        {preview?.changes ? `Assign ${preview.changes} lead${preview.changes === 1 ? "" : "s"}` : "Assign"}
                    </Button>
                </ModalFooter>
            </ModalContent>
        </Modal>
    );
};

export default BulkAssignModal;
