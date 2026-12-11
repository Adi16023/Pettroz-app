import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf, scoped } from "../../core/api";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { Button, Empty, ErrorNotice, Loading, Picker, Screen } from "../../ui";
import { HrmsCta, HrmsListCard, HrmsPageHeader, HrmsSearch, HrmsSoftCard } from "../../ui/hrms-chrome";
import { Text } from "../../ui/typography";
import { hrms } from "../../ui/hrms-theme";
import { employeeCode, employeeDesignation } from "./attendance-calculations";
import { Editor, field, object, options, text, useNestedDismiss, type RecordData } from "./shared";
import { STAFF_TYPES } from "./model";
import { StaffAttachments } from "./files";
import { useAttendanceNav } from "./attendance-nav";

const crewOnly = (row: RecordData) => row.role === "staff" || row.role === "manager";

export function EmployeesHub() {
  const { outletId } = useSession();
  const people = useResource<RecordData[]>(outletId ? scoped("/api/parties", outletId) : null);
  const write = useWrite();
  const [search, setSearch] = useState("");
  const [chip, setChip] = useState("all");
  const [selected, setSelected] = useState<RecordData | null>(null);
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const intent = useAttendanceNav(s => s.intent);
  const clearIntent = useAttendanceNav(s => s.clearIntent);
  useNestedDismiss(Boolean(selected) && !editing && !creating, () => setSelected(null));
  const crew = useMemo(() => (people.data ?? []).filter(crewOnly), [people.data]);
  const departments = useMemo(() => {
    const set = new Set(crew.map(person => text(object(person.profile).department || person.designation || "General")).filter(Boolean));
    return ["all", ...[...set].slice(0, 6)];
  }, [crew]);
  const rows = crew.filter(person => {
    const dept = text(object(person.profile).department || person.designation || "General");
    const hay = `${text(person.name)} ${dept} ${employeeDesignation(person)} ${text(person.phone)}`.toLowerCase();
    return hay.includes(search.toLowerCase()) && (chip === "all" || dept === chip);
  });
  const reload = () => { void people.refetch(); };

  const [seenIntent, setSeenIntent] = useState<string | null>(null);
  if (intent !== seenIntent) {
    setSeenIntent(intent);
    if (intent === "create-employee") {
      setSelected(null);
      setEditing(false);
      setCreating(true);
    }
  }
  useEffect(() => {
    if (intent === "create-employee") clearIntent();
  }, [intent, clearIntent]);

  if (creating) {
    return <Editor
      title="Add employee"
      initial={{
        name: "",
        phone: "",
        email: "",
        password: "",
        role: "staff",
        staffType: "pump_boy",
        designation: "",
        employeeCode: "",
        address: "",
        gender: "",
        dob: "",
        department: "",
        employmentType: "Full Time",
        reportingManager: "",
        shift: "",
      }}
      fields={[
        field("name", "Full name", { required: true }),
        field("phone", "Mobile", { kind: "phone", required: true }),
        field("email", "Email", { kind: "email" }),
        field("password", "Initial password", { kind: "password", required: true, hint: "At least 4 characters." }),
        field("role", "Role", { options: options(["staff", "manager"]), required: true }),
        field("staffType", "Staff type", { options: options(STAFF_TYPES), hidden: draft => draft.role !== "staff" }),
        field("designation", "Designation"),
        field("employeeCode", "Employee ID"),
        field("address", "Address", { kind: "multiline" }),
        field("gender", "Gender", { options: options(["", "Male", "Female", "Other"]) }),
        field("dob", "Date of birth", { kind: "date" }),
        field("department", "Department"),
        field("employmentType", "Employment type", { options: options(["Full Time", "Part Time", "Contract"]) }),
        field("reportingManager", "Reporting manager"),
        field("shift", "Preferred shift"),
      ]}
      busy={write.busy}
      error={write.error}
      onClose={() => { setCreating(false); write.clearError(); }}
      onSave={async draft => {
        if (text(draft.password).length < 4) throw new Error("Password must be at least 4 characters.");
        if (!text(draft.phone).replace(/\D/g, "")) throw new Error("Mobile is required.");
        await write.save("/api/parties", {
          outletId,
          role: draft.role,
          name: draft.name,
          phone: draft.phone,
          email: draft.email,
          password: draft.password,
          staffType: draft.role === "manager" ? null : draft.staffType,
          designation: draft.designation,
          employeeCode: draft.employeeCode,
          address: draft.address,
          profile: {
            gender: draft.gender,
            dob: draft.dob,
            department: draft.department,
            employmentType: draft.employmentType,
            reportingManager: draft.reportingManager,
            shift: draft.shift,
          },
        });
        setCreating(false);
        reload();
      }}
    />;
  }

  if (editing && selected) {
    const profile = object(selected.profile);
    return <Editor
      title="Edit profile"
      initial={{
        gender: text(profile.gender),
        dob: text(profile.dob),
        department: text(profile.department),
        employmentType: text(profile.employmentType),
        reportingManager: text(profile.reportingManager),
        shift: text(profile.shift),
      }}
      fields={[
        field("gender", "Gender", { options: options(["", "Male", "Female", "Other"]) }),
        field("dob", "Date of birth", { kind: "date" }),
        field("department", "Department"),
        field("employmentType", "Employment type", { options: options(["Full Time", "Part Time", "Contract"]) }),
        field("reportingManager", "Reporting manager"),
        field("shift", "Preferred shift"),
      ]}
      busy={write.busy}
      error={write.error}
      onClose={() => { setEditing(false); write.clearError(); }}
      onSave={async draft => {
        await write.save(`/api/parties/${selected.id}`, {
          profile: {
            ...profile,
            gender: draft.gender,
            dob: draft.dob,
            department: draft.department,
            employmentType: draft.employmentType,
            reportingManager: draft.reportingManager,
            shift: draft.shift,
          },
        }, "PATCH");
        setEditing(false);
        setSelected(null);
        reload();
      }}
    />;
  }

  if (selected) {
    const profile = object(selected.profile);
    return <Screen title="" showHeading={false}>
      <HrmsPageHeader title="Employee profile" />
      <HrmsSoftCard style={s.hero}>
        <View style={s.avatar}><Text style={s.avatarText}>{text(selected.name).slice(0, 1).toUpperCase()}</Text></View>
        <Text style={s.name}>{text(selected.name)}</Text>
        <Text style={s.meta}>{employeeDesignation(selected)} · {employeeCode(selected)}</Text>
        <View style={[s.pill, selected.active === false ? s.pillOff : s.pillOn]}>
          <Text style={s.pillText}>{selected.active === false ? "Inactive" : "Active"}</Text>
        </View>
      </HrmsSoftCard>
      <HrmsSoftCard>
        <Info label="Phone" value={text(selected.phone) || "—"} />
        <Info label="Email" value={text(selected.email) || "—"} />
        <Info label="Department" value={text(profile.department) || "—"} />
        <Info label="Employment type" value={text(profile.employmentType) || "—"} />
        <Info label="Reporting manager" value={text(profile.reportingManager) || "—"} />
        <Info label="Preferred shift" value={text(profile.shift) || "—"} />
        <Info label="Address" value={text(selected.address) || "—"} />
      </HrmsSoftCard>
      <StaffAttachments person={selected} />
      <HrmsCta title="Edit profile" onPress={() => setEditing(true)} />
    </Screen>;
  }

  return <Screen title="" showHeading={false} refreshing={people.isRefetching} onRefresh={reload}>
    <HrmsPageHeader
      title="Employees"
      subtitle="Workforce directory"
      action={<Button title="Add" onPress={() => setCreating(true)} />}
    />
    <HrmsSearch value={search} onChangeText={setSearch} placeholder="Search by name, department, or designation" />
    <Picker
      label="Department"
      value={chip}
      options={departments.map(item => ({ value: item, label: item === "all" ? "All departments" : item }))}
      onChange={setChip}
    />
    <ErrorNotice message={people.error ? messageOf(people.error) : null} retry={reload} />
    {people.isLoading ? <Loading /> : null}
    <View style={s.list}>
      {rows.map(person => (
        <HrmsListCard
          key={person.id}
          title={text(person.name)}
          subtitle={`${employeeDesignation(person)} · ${text(object(person.profile).department || "General")}`}
          meta={text(person.phone)}
          badge={person.active === false ? "Offline" : "Active"}
          avatarText={text(person.name)}
          onPress={() => setSelected(person)}
        />
      ))}
      {!rows.length ? <Empty text="No employees found." /> : null}
    </View>
  </Screen>;
}

function Info({ label, value }: { label: string; value: string }) {
  return <View style={s.info}>
    <Text style={s.infoLabel}>{label}</Text>
    <Text style={s.infoValue}>{value}</Text>
  </View>;
}

const s = StyleSheet.create({
  list: { gap: 10 },
  hero: { alignItems: "center", gap: 8 },
  avatar: {
    width: 72, height: 72, borderRadius: 36, backgroundColor: hrms.soft,
    alignItems: "center", justifyContent: "center", marginBottom: 4,
  },
  avatarText: { fontSize: 28, fontWeight: "700", color: hrms.ink },
  name: { fontSize: 22, fontWeight: "700", color: hrms.ink },
  meta: { fontSize: 13, color: hrms.muted },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  pillOn: { backgroundColor: "#E7F6EC" },
  pillOff: { backgroundColor: hrms.iconWash },
  pillText: { fontSize: 12, fontWeight: "700", color: hrms.ink },
  info: { gap: 3, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: hrms.border },
  infoLabel: { fontSize: 12, color: hrms.muted, fontWeight: "600" },
  infoValue: { fontSize: 15, color: hrms.ink, fontWeight: "600" },
});
