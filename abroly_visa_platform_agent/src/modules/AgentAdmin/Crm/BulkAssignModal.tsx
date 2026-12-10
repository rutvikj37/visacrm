import { useEffect, useMemo, useState } from "react";
import { Button, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Spinner } from "@heroui/react";
import { Check, Search, Shuffle, User, UserMinus } from "lucide-react";
import useApiCallUtils from "@/hooks/useApiCallUtils";

/** What the bulk assignment applies to: picked leads, or every lead matching the inbox filters. */
export type BulkTarget = { uuids: string[] } | { all_matching: true; filters: Record<string, string> };

type Preview = { matched: number; changes: number; unchanged: number; per_member: Record<string, number> };

const ROLE_LABELS: Record<string, string> = { branch_manager: "Branch manager", counsellor: "Counsellor", accounts: "Accounts" };
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";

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
    const [query, setQuery] = useState("");
    const [preview, setPreview] = useState<Preview | null>(null);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        setMode("one"); setPerson(""); setMembers([]); setQuery(""); setPreview(null);
    }, [isOpen]);

    const action = mode === "one" ? "assign" : "assign_split";
    const value: number | null | number[] | undefined = mode === "one"
        ? (person ? (person === "none" ? null : Number(person)) : undefined)
        : (members.length >= 2 ? members.map(Number) : undefined);

    // ask the server how many leads would change (it checks scope and skips converted leads)
    useEffect(() => {
        if (!isOpen || value === undefined) { setPreview(null); setLoading(false); return; }
        let stale = false;
        setLoading(true);
        const t = setTimeout(async () => {
            const { success, data } = await commonPostAPICall({ ...target, action, value, dry_run: true }, "crm/leads/bulk");
            if (stale) return;
            setPreview(success ? data : null);
            setLoading(false);
        }, 200);
        return () => { stale = true; clearTimeout(t); };
    }, [isOpen, action, JSON.stringify(value), JSON.stringify(target)]); // eslint-disable-line react-hooks/exhaustive-deps

    const nameOf = (id: string) => id === "none" ? "Unassigned" : (team.find((m) => String(m.id) === id)?.username || `#${id}`);
    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return q ? team.filter((m) => `${m.username || ""} ${m.designation || ""}`.toLowerCase().includes(q)) : team;
    }, [team, query]);
    const allPicked = visible.length > 0 && visible.every((m) => members.includes(String(m.id)));

    const toggleMember = (id: string) => setMembers((list) => list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
    const pickAll = () => setMembers((list) => allPicked
        ? list.filter((id) => !visible.some((m) => String(m.id) === id))
        : [...new Set([...list, ...visible.map((m) => String(m.id))])]);

    const submit = async () => {
        if (value === undefined || !preview?.changes) return;
        setSaving(true);
        const ok = await onAssign(action, value);
        setSaving(false);
        if (ok) onOpenChange(false);
    };

    const isTarget = "all_matching" in target;
    const perPerson = mode === "split" && members.length >= 2 && preview ? Math.round(preview.changes / members.length) : 0;

    const modeCard = ({ k, icon, title, text }: { k: "one" | "split"; icon: React.ReactNode; title: string; text: string }) => (
        <button key={k} type="button" onClick={() => setMode(k)} aria-pressed={mode === k}
            className={`flex-1 text-left rounded-large border-2 p-3 transition-colors ${mode === k ? "border-primary bg-primary-50" : "border-default-200 hover:border-default-300"}`}>
            <div className="flex items-center gap-2 font-medium text-sm">{icon}{title}</div>
            <p className="text-xs text-default-500 mt-1">{text}</p>
        </button>
    );

    const personRow = ({ id, name, sub, avatar }: { id: string; name: string; sub?: string; avatar: React.ReactNode }) => {
        const picked = mode === "one" ? person === id : members.includes(id);
        const share = mode === "split" && picked ? preview?.per_member?.[id] : undefined;
        return (
            <button key={id} type="button" role={mode === "one" ? "radio" : "checkbox"} aria-checked={picked}
                onClick={() => mode === "one" ? setPerson(id) : toggleMember(id)}
                className={`w-full flex items-center gap-3 rounded-medium px-3 py-2 text-left transition-colors ${picked ? "bg-primary-50 ring-1 ring-primary" : "hover:bg-default-100"}`}>
                {avatar}
                <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium truncate">{name}</span>
                    {sub && <span className="block text-xs text-default-500 truncate">{sub}</span>}
                </span>
                {share !== undefined && <span className="text-xs text-default-500 whitespace-nowrap">{share} lead{share === 1 ? "" : "s"}</span>}
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center border ${mode === "one" ? "rounded-full" : "rounded-md"} ${picked ? "bg-primary border-primary text-white" : "border-default-300"}`}>
                    {picked && <Check size={12} strokeWidth={3} />}
                </span>
            </button>
        );
    };

    return (
        <Modal isOpen={isOpen} onOpenChange={onOpenChange} size="lg" scrollBehavior="inside">
            <ModalContent>
                <ModalHeader className="flex flex-col gap-0.5">
                    <span>Assign {count} lead{count === 1 ? "" : "s"}</span>
                    <span className="text-xs font-normal text-default-500">{isTarget ? "Every lead matching your current filters" : "The leads you ticked"}</span>
                </ModalHeader>
                <ModalBody className="gap-4">
                    <div className="flex gap-3">
                        {modeCard({ k: "one", icon: <User size={16} />, title: "One person", text: "Give all of them to one team member." })}
                        {modeCard({ k: "split", icon: <Shuffle size={16} />, title: "Split evenly", text: "Share them out in turn between several people." })}
                    </div>

                    <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium">{mode === "one" ? "Assign to" : `Split between${members.length ? ` (${members.length} picked)` : ""}`}</span>
                            {mode === "split" && team.length > 1 && (
                                <button type="button" className="text-xs text-primary font-medium hover:underline" onClick={pickAll}>{allPicked ? "Clear all" : "Pick everyone"}</button>
                            )}
                        </div>
                        {team.length > 6 && (
                            <Input size="sm" aria-label="Search team" placeholder="Search team" value={query} onValueChange={setQuery} startContent={<Search size={14} className="text-default-400" />} isClearable onClear={() => setQuery("")} />
                        )}
                        <div className="flex flex-col gap-1 max-h-64 overflow-y-auto -mx-1 px-1 py-1" role={mode === "one" ? "radiogroup" : "group"}>
                            {mode === "one" && !query && (
                                personRow({ id: "none", name: "Unassigned", sub: "Take these leads off everyone",
                                    avatar: <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-default-100 text-default-500"><UserMinus size={15} /></span> })
                            )}
                            {visible.map((m) => personRow({
                                id: String(m.id), name: m.username || `#${m.id}`,
                                sub: m.designation || ROLE_LABELS[m.team_role] || (m.role === "agent" ? "Owner" : undefined),
                                avatar: <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-100 text-primary text-xs font-semibold">{initials(m.username || "")}</span>,
                            }))}
                            {!visible.length && <p className="text-sm text-default-500 px-3 py-2">No one matches "{query}".</p>}
                        </div>
                    </div>

                    <div className="rounded-medium bg-default-100 px-3 py-2.5 text-sm min-h-[52px] flex items-center" aria-live="polite">
                        {value === undefined ? (
                            <span className="text-default-500">
                                {mode === "one" ? "Pick who should handle these leads." : members.length === 1 ? "Pick at least one more person to split between." : "Pick two or more people to split between."}
                            </span>
                        ) : loading ? (
                            <span className="flex items-center gap-2 text-default-500"><Spinner size="sm" /> Checking the leads...</span>
                        ) : preview ? (
                            <div className="flex flex-col gap-0.5">
                                <span className="font-medium">
                                    {preview.changes
                                        ? mode === "one"
                                            ? `${preview.changes} lead${preview.changes === 1 ? "" : "s"} will go to ${nameOf(person)}.`
                                            : `${preview.changes} lead${preview.changes === 1 ? "" : "s"} will be shared between ${members.length} people (about ${perPerson} each).`
                                        : mode === "one" && person === "none" ? "These leads are already unassigned." : "Nothing to change - these leads are already with them."}
                                </span>
                                {(preview.unchanged > 0 || preview.matched < count) && (
                                    <span className="text-xs text-default-500">
                                        {[
                                            preview.unchanged > 0 ? `${preview.unchanged} already with ${mode === "one" ? "them" : "their person"}` : null,
                                            preview.matched < count ? `${count - preview.matched} converted lead${count - preview.matched === 1 ? "" : "s"} skipped` : null,
                                        ].filter(Boolean).join(" · ")}
                                    </span>
                                )}
                            </div>
                        ) : <span className="text-default-500">Could not check these leads. Try again.</span>}
                    </div>
                </ModalBody>
                <ModalFooter>
                    <Button variant="light" onPress={() => onOpenChange(false)}>Cancel</Button>
                    <Button color="primary" isLoading={saving} isDisabled={loading || !preview?.changes} onPress={submit}>
                        {preview?.changes ? `Assign ${preview.changes} lead${preview.changes === 1 ? "" : "s"}` : "Assign"}
                    </Button>
                </ModalFooter>
            </ModalContent>
        </Modal>
    );
};

export default BulkAssignModal;
