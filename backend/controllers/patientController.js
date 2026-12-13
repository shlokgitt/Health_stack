import { pool } from "../models/db.js";

export async function getPatientVisits(req, res) {
  try {
    const { phcId } = req.params;

    const result = await pool.query(
      `
      SELECT id, date, patient_count, beds_occupied, disease_category
      FROM patient_visit
      WHERE phc_id = $1
      ORDER BY date DESC
      LIMIT 30
      `,
      [phcId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        error: "No patient visits found for this PHC",
      });
    }

    res.json(result.rows);
  } catch (error) {
    console.error("Error fetching patient visits:", error);
    res.status(500).json({
      error: "Failed to fetch patient visits",
      details: error.message,
    });
  }
}
