import test from "node:test";
import assert from "node:assert/strict";
import {
  isAdminUser,
  isPhcInAdminScope,
  maskPhone,
  phcScopeCondition,
} from "../services/adminScope.js";

test("enforces district and state admin jurisdiction scopes", () => {
  const districtAdmin = {
    role: "DISTRICT_ADMIN",
    assigned_state: "Uttar Pradesh",
    assigned_district: "Allahabad",
  };
  const stateAdmin = {
    role: "STATE_ADMIN",
    assigned_state: "Rajasthan",
    assigned_district: null,
  };
  const phcUser = { role: "PHC", phc_id: "PHC001" };

  assert.equal(isAdminUser(districtAdmin), true);
  assert.equal(isAdminUser(stateAdmin), true);
  assert.equal(isAdminUser(phcUser), false);

  assert.equal(
    isPhcInAdminScope(districtAdmin, {
      state: "Uttar Pradesh",
      district: "Allahabad",
    }),
    true
  );
  assert.equal(
    isPhcInAdminScope(districtAdmin, {
      state: "Uttar Pradesh",
      district: "Pilibhit",
    }),
    false
  );
  assert.equal(
    isPhcInAdminScope(stateAdmin, { state: "Rajasthan", district: "Ajmer" }),
    true
  );
  assert.equal(
    isPhcInAdminScope(stateAdmin, {
      state: "Uttar Pradesh",
      district: "Allahabad",
    }),
    false
  );
});

test("builds parameterized SQL scope clauses and masks phone numbers", () => {
  const districtClause = phcScopeCondition(
    {
      role: "DISTRICT_ADMIN",
      assigned_state: "Uttar Pradesh",
      assigned_district: "Allahabad",
    },
    "p",
    2
  );
  assert.equal(districtClause.sql, "p.state = $2 AND p.district = $3");
  assert.deepEqual(districtClause.params, ["Uttar Pradesh", "Allahabad"]);

  assert.equal(maskPhone("+919876543210"), "***3210");
  assert.equal(maskPhone(null), null);
});
