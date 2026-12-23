import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTransferNotification,
  canPerformTransferAction,
  getTransferParticipant,
  validateE164Phone,
  validatePositiveInteger,
} from "../services/transferWorkflow.js";

const transfer = {
  source_phc: "PHC002",
  destination_phc: "PHC001",
  status: "proposed",
};

test("only the donor can offer a partial quantity", () => {
  assert.equal(
    canPerformTransferAction(
      { role: "PHC", phc_id: "PHC002" },
      transfer,
      "offer_partial"
    ),
    true
  );
  assert.equal(
    canPerformTransferAction(
      { role: "PHC", phc_id: "PHC001" },
      transfer,
      "offer_partial"
    ),
    false
  );
});

test("only the requester can accept a partial offer", () => {
  const offered = { ...transfer, status: "partial_offered" };
  assert.equal(
    canPerformTransferAction(
      { role: "PHC", phc_id: "PHC001" },
      offered,
      "accept_offer"
    ),
    true
  );
  assert.equal(
    canPerformTransferAction(
      { role: "PHC", phc_id: "PHC002" },
      offered,
      "accept_offer"
    ),
    false
  );
});

test("an unrelated PHC cannot act on a transfer", () => {
  assert.equal(
    getTransferParticipant(
      { role: "PHC", phc_id: "PHC003" },
      transfer
    ),
    null
  );
  assert.equal(
    canPerformTransferAction(
      { role: "PHC", phc_id: "PHC003" },
      transfer,
      "approve"
    ),
    false
  );
});

test("quantities and driver phone numbers require strict formats", () => {
  assert.equal(validatePositiveInteger("25"), 25);
  assert.equal(validatePositiveInteger("2.5"), null);
  assert.equal(validatePositiveInteger("-1"), null);
  assert.equal(validateE164Phone("+14155552671"), true);
  assert.equal(validateE164Phone("4155552671"), false);
});

test("builds actionable donor and requester notifications across the partial-offer lifecycle", () => {
  const base = {
    source_phc: "PHC002",
    source_phc_name: "PHC Two",
    destination_phc: "PHC001",
    destination_phc_name: "PHC One",
    medicine_name: "Paracetamol",
    unit: "tablet",
    quantity: 50,
    requested_quantity: 50,
    offered_quantity: 25,
    offer_message: "I have 25 extra tablets, will you need them?",
  };

  const incoming = buildTransferNotification({ ...base, status: "proposed" }, "PHC002");
  assert.equal(incoming.requires_action, true);
  assert.equal(incoming.category, "incoming_request");
  assert.match(incoming.summary, /50 tablet of Paracetamol/);

  const partial = buildTransferNotification(
    { ...base, status: "partial_offered" },
    "PHC001"
  );
  assert.equal(partial.requires_action, true);
  assert.equal(partial.category, "partial_offer");
  assert.match(partial.summary, /25 of 50/);
  assert.match(partial.summary, /I have 25 extra tablets/);

  const confirm = buildTransferNotification(
    { ...base, status: "requester_accepted" },
    "PHC002"
  );
  assert.equal(confirm.requires_action, true);
  assert.equal(confirm.category, "confirm_offer");

  const approved = buildTransferNotification(
    { ...base, status: "approved", quantity: 25, delivery_status: null },
    "PHC001"
  );
  assert.equal(approved.category, "approved");
  assert.match(approved.headline, /PHC Two approved/);
  assert.match(approved.summary, /25 tablet/);

  const donorAssign = buildTransferNotification(
    { ...base, status: "approved", quantity: 25, delivery_status: null },
    "PHC002"
  );
  assert.equal(donorAssign.requires_action, true);
  assert.equal(donorAssign.category, "assign_delivery");
});
