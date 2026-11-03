import { describe, expect, it } from "vitest";
import { POLICY_GROUPS, patchPolicy, readPolicy } from "./policy-model";

const group = (section: string, title: string) => POLICY_GROUPS[section].find(item => item.title === title)!;
describe("attendance policy schema and lossless updates", () => {
  it("covers every active web policy section", () => {
    expect(Object.keys(POLICY_GROUPS)).toEqual(["general", "attendance", "payroll", "leave", "users", "roles"]);
  });
  for (const [section, groups] of Object.entries(POLICY_GROUPS)) {
    it(`has unique internal keys and typed labels in ${section}`, () => {
      const controls = groups.flatMap(item => item.controls);
      expect(new Set(controls.map(item => item.key)).size).toBe(controls.length);
      expect(controls.every(item => item.label && item.source && item.store)).toBe(true);
    });
  }
  it("keeps commented-out GPS and attendance-method controls parked", () => {
    const labels = POLICY_GROUPS.attendance.flatMap(item => item.controls.map(control => control.source));
    expect(labels).not.toContain("Enable GPS");
    expect(labels).not.toContain("Allowed radius (meters)");
    expect(labels).not.toContain("Mobile App");
  });
  it("reads exact duplicate statutory slots independently", () => {
    const saved = { fields: { "Employee contribution %": ["10", "0.9"], "Employer contribution %": ["11", "3.5"] } };
    const controls = group("payroll", "Employee state insurance").controls;
    expect(readPolicy(saved, controls)["fields:Employee contribution %:1"]).toBe("0.9");
    expect(readPolicy(saved, group("payroll", "Provident fund").controls)["fields:Employee contribution %:0"]).toBe("10");
  });
  it("updates ESI without overwriting PF, future slots, checks, logo or unknown properties", () => {
    const controls = group("payroll", "Employee state insurance").controls;
    const saved = {
      fields: { "Employee contribution %": ["10", "0.9", "future"], "Employer contribution %": ["11", "3.5"], retained: ["value"] },
      checks: { retained: [true] }, toggles: { retained: false }, permissions: { "Payroll|View": false }, logoKey: "logo", future: "keep",
    };
    const draft = { ...readPolicy(saved, controls), "fields:Employee contribution %:1": 0.75 };
    const result = patchPolicy(saved, controls, draft, POLICY_GROUPS.payroll.flatMap(item => item.controls));
    expect(result.fields).toEqual({ "Employee contribution %": ["10", "0.75", "future"], "Employer contribution %": ["11", "3.5"], retained: ["value"], "ESI wage limit": ["21000"] });
    expect(result.checks).toEqual(saved.checks);
    expect(result.permissions).toEqual(saved.permissions);
    expect(result.logoKey).toBe("logo");
    expect(result.future).toBe("keep");
    expect(saved.fields["Employee contribution %"]).toEqual(["10", "0.9", "future"]);
  });
  it("retains web PF defaults when saving ESI before PF was ever saved", () => {
    const controls = group("payroll", "Employee state insurance").controls;
    const result = patchPolicy({}, controls, readPolicy({}, controls), POLICY_GROUPS.payroll.flatMap(item => item.controls));
    expect(result.fields).toMatchObject({ "Employee contribution %": ["12", "0.75"], "Employer contribution %": ["12", "3.25"] });
  });
  it("keeps checks as indexed booleans and toggles as scalar booleans", () => {
    const controls = group("attendance", "Overtime").controls;
    const saved = { checks: { "Include overtime in payroll calculation": [false, true] }, toggles: { retained: false } };
    const result = patchPolicy(saved, controls, readPolicy(saved, controls));
    expect(result.checks).toMatchObject({ "Include overtime in payroll calculation": [false, true], "Require manager approval for overtime": [false] });
    expect(result.toggles).toEqual({ retained: false, "Enable overtime": true });
  });
  it("persists permission keys without changing other modules or actual user grants", () => {
    const controls = group("users", "Attendance").controls;
    const saved = { permissions: { "Settings|Owner": false, "Attendance|Employee": false }, permissionGrants: ["billing"] };
    const draft = { ...readPolicy(saved, controls), "permissions:Attendance|Employee:0": true };
    expect(patchPolicy(saved, controls, draft)).toMatchObject({
      permissions: { "Settings|Owner": false, "Attendance|Employee": true, "Attendance|Owner": true, "Attendance|Manager": true }, permissionGrants: ["billing"],
    });
  });
  it("provides all user-role and action-right permission cells", () => {
    expect(POLICY_GROUPS.users.flatMap(item => item.controls).filter(item => item.store === "permissions")).toHaveLength(24);
    expect(POLICY_GROUPS.roles.flatMap(item => item.controls).filter(item => item.store === "permissions")).toHaveLength(48);
  });
  it("reads legacy scalar values without losing explicit false or zero", () => {
    const controls = group("general", "Working preferences").controls;
    const draft = readPolicy({ fields: { "Late mark grace (minutes)": "0" }, checks: { Mon: false } }, controls);
    expect(draft["fields:Late mark grace (minutes):0"]).toBe("0");
    expect(draft["checks:Mon:0"]).toBe(false);
  });
});
