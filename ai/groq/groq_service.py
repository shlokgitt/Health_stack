"""GroqCloud integration for recommendation explanations and translation.

Two functions:
  1. explain_recommendation() - turns a structured transfer recommendation
     into a natural-language explanation for the "AI Recommendation" card.
  2. translate_alert() - localizes alert/summary text into Hindi (or
     another language) for the multilingual requirement.

Requires GROQ_API_KEY in the environment.
"""

import os
from openai import OpenAI
from dotenv import load_dotenv

load_dotenv()

GROQ_API_KEY = os.environ.get("GROQ_API_KEY")
MODEL_NAME = os.environ.get("GROQ_MODEL", "openai/gpt-oss-120b")

_client = (
    OpenAI(api_key=GROQ_API_KEY, base_url="https://api.groq.com/openai/v1")
    if GROQ_API_KEY
    else None
)


def _generate_text(prompt: str) -> str:
    if _client is None:
        raise RuntimeError("GROQ_API_KEY is not configured")
    response = _client.chat.completions.create(
        model=MODEL_NAME,
        messages=[{"role": "user", "content": prompt}],
    )
    text = response.choices[0].message.content
    if not text:
        raise RuntimeError("GroqCloud returned an empty response")
    return text.strip()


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

    return _generate_text(prompt)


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

    return _generate_text(prompt)


if __name__ == "__main__":
    # Quick manual test (requires GROQ_API_KEY set)
    explanation = explain_recommendation(
        source_phc="PHC-107", destination_phc="PHC-204", medicine="Insulin",
        quantity=250, distance_km=42, shortage_risk_pct=91,
    )
    print("Explanation:", explanation)

    hindi = translate_alert("Insulin stock-out predicted within 3 days at PHC-204.")
    print("Hindi:", hindi)
