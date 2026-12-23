export function isAdminUser(user) {
  return ["DISTRICT_ADMIN", "STATE_ADMIN"].includes(user?.role);
}

/**
 * Checks whether a PHC row (with { state, district }) is inside an admin's jurisdiction.
 * Unscoped admins (null assigned_state) can access all facilities.
 */
export function isPhcInAdminScope(user, phc) {
  if (!isAdminUser(user)) return false;
  if (!user.assigned_state) return true;
  if (phc?.state !== user.assigned_state) return false;
  if (user.role === "DISTRICT_ADMIN" && user.assigned_district) {
    return phc?.district === user.assigned_district;
  }
  return true;
}

/**
 * Returns a parameterized SQL WHERE condition matching a PHC table alias.
 */
export function phcScopeCondition(user, alias, startIndex = 1) {
  const params = [];
  const clauses = [];

  if (user?.assigned_state) {
    params.push(user.assigned_state);
    clauses.push(`${alias}.state = $${startIndex + params.length - 1}`);
  }
  if (user?.role === "DISTRICT_ADMIN" && user?.assigned_district) {
    params.push(user.assigned_district);
    clauses.push(`${alias}.district = $${startIndex + params.length - 1}`);
  }

  return {
    sql: clauses.length > 0 ? clauses.join(" AND ") : "TRUE",
    params,
  };
}

/**
 * Masks a phone number for oversight views so full personal numbers are never exposed.
 */
export function maskPhone(value) {
  if (typeof value !== "string" || value.length < 4) return null;
  return `***${value.slice(-4)}`;
}
