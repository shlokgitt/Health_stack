"""
Google Gemini integration - satisfies the hackathon's mandatory GenAI
requirement (see plan doc Section 6a).

Uses the current `google-genai` SDK (the older `google-generativeai`
package is deprecated and no longer receiving updates).

Two functions:
  1. explain_recommendation() - turns a structured transfer recommendation
     into a natural-language explanation for the "AI Recommendation" card.
  2. translate_alert() - localizes alert/summary text into Hindi (or
     another language) for the multilingual requirement.

Requires GEMINI_API_KEY in the environment.
"""

import os
from google import genai
from dotenv import load_dotenv

load_dotenv()

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY")
MODEL_NAME = "gemini-3.8-flash"

_client = genai.Client(api_key=GEMINI_API_KEY) if GEMINI_API_KEY else None


def explain_recommendation(source_phc: str, destination_phc: str, medicine: str,
                            quantity: int, distance_km: float, shortage_risk_pct: float,
                            days_remaining: float | None = None,
                            supplier_lead_time_days: int | None = None,
                            batch_no: str | None = None,
                            expiry_date: str | None = None,
                            projected_waste_avoided: int = 0,
                            procurement_context: str | None = None) -> str:
    """
    Generates the natural-language "Reasons" text shown on the AI
    Recommendation card (plan doc Section 12, Screen 6).
    """
    if _client is None:
        fallback = (f"{destination_phc} has a {shortage_risk_pct}% shortage risk for {medicine}. "
                    f"{source_phc} is {distance_km} km away. A transfer of {quantity} units is recommended.")
        if days_remaining is not None and supplier_lead_time_days is not None:
            fallback += (f" Current stock covers about {days_remaining} days, "
                         f"compared with a {supplier_lead_time_days}-day supplier lead time.")
        if batch_no and expiry_date:
            fallback += f" The selected batch {batch_no} expires on {expiry_date}."
        if projected_waste_avoided > 0:
            fallback += f" This avoids {projected_waste_avoided} projected-waste units."
        if procurement_context:
            fallback += f" {procurement_context}"
        return fallback

    facts = [
        f"- Destination facility: {destination_phc}",
        f"- Shortage risk: {shortage_risk_pct}%",
        f"- Medicine: {medicine}",
        f"- Source facility: {source_phc}",
        f"- Distance: {distance_km} km",
        f"- Recommended transfer quantity: {quantity} units",
    ]
    if days_remaining is not None:
        facts.append(f"- Destination stock cover: {days_remaining} days")
    if supplier_lead_time_days is not None:
        facts.append(f"- Supplier lead time: {supplier_lead_time_days} days")
    if batch_no:
        facts.append(f"- Donor batch: {batch_no}")
    if expiry_date:
        facts.append(f"- Donor batch expiry date: {expiry_date}")
    if projected_waste_avoided > 0:
        facts.append(
            f"- Projected waste avoided by this transfer: {projected_waste_avoided} units"
        )
    if procurement_context:
        facts.append(f"- Procurement planning context: {procurement_context}")

    prompt = f"""You explain deterministic medicine redistribution decisions to
healthcare staff. Write a short, clear explanation of why the shortage occurs,
which PHCs are affected, and how the proposed action reduces risk.

Use only the supplied facts. Do not invent numbers, causes, or actions. The
numbers and decision are already calculated by the system; explain them rather
than changing the recommendation.

Facts:
{chr(10).join(facts)}"""

    response = _client.models.generate_content(model=MODEL_NAME, contents=prompt)
    return response.text.strip()


def translate_alert(english_text: str, target_language: str = "Hindi") -> str:
    """
    Translates an alert or summary message into the target language for
    the multilingual requirement. Kept as a thin, reusable wrapper so the
    same pattern covers alerts, dashboard summaries, etc.
    """
    if _client is None:
        return english_text  # fallback: return English unchanged

    prompt = f"""Translate the following healthcare alert message into {target_language}.
Keep it natural for a healthcare worker to read, not a literal word-for-word
translation. Return only the translated text, nothing else.

Message: {english_text}"""

    response = _client.models.generate_content(model=MODEL_NAME, contents=prompt)
    return response.text.strip()


if __name__ == "__main__":
    # Quick manual test (requires GEMINI_API_KEY set)
    explanation = explain_recommendation(
        source_phc="PHC-107", destination_phc="PHC-204", medicine="Insulin",
        quantity=250, distance_km=42, shortage_risk_pct=91,
    )
    print("Explanation:", explanation)

    hindi = translate_alert("Insulin stock-out predicted within 3 days at PHC-204.")
    print("Hindi:", hindi)
