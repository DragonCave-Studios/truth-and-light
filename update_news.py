import os
import json
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from google import genai

FEEDS = [
    ("BBC UK News", "https://feeds.bbci." + "co.uk/news/uk/rss.xml"),
    ("BBC England Regions", "https://feeds.bbci." + "co.uk/news/england/rss.xml"),
    ("Sky News UK", "https://feeds.skynews." + "com/feeds/rss/uk.xml"),
    ("The Guardian UK", "https://www.theguardian." + "com/uk/rss"),
    ("Al Jazeera World", "https://www.aljazeera." + "com/xml/rss/all.xml")
]

def load_existing_articles():
    if not os.path.exists("data.js"):
        return list()
    try:
        with open("data.js", "r", encoding="utf-8") as f:
            raw = f.read().strip()
        prefix = "const FALLBACK_DATA = "
        if raw.startswith(prefix):
            json_str = raw[len(prefix):].rstrip(";").strip()
            return json.loads(json_str).get("articles", list())
    except Exception:
        pass
    return list()

def fetch_headlines():
    items = list()
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Accept": "application/rss+xml, application/xml, text/xml"
    }
    for outlet, url in FEEDS:
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=12) as resp:
                xml_data = resp.read()
            root = ET.fromstring(xml_data)
            count = 0
            for item in root.findall(".//item")[:15]:
                title = item.findtext("title", "").strip()
                desc = item.findtext("description", "").strip()
                link = item.findtext("link", "").strip()
                if title and link:
                    items.append({"outlet": outlet, "title": title, "summary": desc, "url": link})
                    count += 1
            print(f"Fetched {count} items from {outlet}")
        except Exception as e:
            print(f"Skipping {outlet}: {e}")
    return items

def synthesize(items):
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "PASTE_YOUR_KEY_HERE":
        raise RuntimeError("Please paste your real GEMINI_API_KEY into run_update.bat.")
    if not items:
        raise RuntimeError("No RSS items were fetched; aborting synthesis.")

    now_gmt = datetime.now(timezone.utc).strftime("%d %b %Y, %H:%M GMT")
    client = genai.Client(api_key=api_key)
    prompt = f"""
You are the automated editor for "Truth & Light" (Veritas et Lux).
Rules:
1. Find up to 6 major news events in the feed data below (prioritize multi-outlet stories plus 1-2 UK regional stories).
2. Write a neutral, dry, factual synthesis (2-3 short paragraphs per story). Strip sensationalism and loaded adjectives. Do NOT copy verbatim.
3. Attach inline citations to sentences:
   - `cites` with `"type": "fact"` and `"id": "1", "2"...` ONLY for facts confirmed by 2+ independent sources.
   - `cites` with `"type": "claim"` and `"id": "a", "b"...` for single-source claims, statements, or opinions.
4. Classify each story:
   - `topic`: one of ["Politics & Law", "Transport & Infrastructure", "Economy & Finance", "Health & Science"]
   - `public_impact`: integer 0-99 measuring practical impact on citizens' lives.
   - `scope`: "Global", "UK National", or "UK Regional".
   - `region`: if UK Regional, one of ["North East", "North West", "Yorkshire", "Midlands", "East of England", "London", "South East", "South West", "Scotland", "Wales", "Northern Ireland"]; else "All".
5. Output strictly valid JSON matching this schema:
{{
  "articles": [
    {{
      "headline": "Neutral factual headline",
      "topic": "Politics & Law",
      "public_impact": 85,
      "scope": "UK National",
      "region": "All",
      "paragraphs": [{{"text": "Neutral sentence ending with space ", "cites": [{{"id": "1", "type": "fact", "url": "https://..."}}]}}],
      "verified_sources": [{{"id": "1", "label": "Outlet — Title", "url": "https://..."}}],
      "claim_sources": [{{"id": "a", "label": "Outlet — Title", "url": "https://..."}}],
      "changelog": "Initial automated synthesis published. No corrections logged."
    }}
  ]
}}

Feed Data:
{json.dumps(items, indent=2)}
"""
    response = client.models.generate_content(
        model="gemini-3.5-flash-lite",
        contents=prompt,
        config={"response_mime_type": "application/json"}
    )
    new_articles = json.loads(response.text).get("articles", list())
    for art in new_articles:
        art["published_gmt"] = now_gmt

    existing = load_existing_articles()
    seen = {a.get("headline", "").strip().lower() for a in new_articles}
    merged = new_articles + [a for a in existing if a.get("headline", "").strip().lower() not in seen]

    with open("data.js", "w", encoding="utf-8") as f:
        f.write("const FALLBACK_DATA = " + json.dumps({"updated_gmt": now_gmt, "articles": merged[:25]}, indent=2, ensure_ascii=False) + ";\n")

if __name__ == "__main__":
    synthesize(fetch_headlines())
    print("Successfully updated data.js with rolling archive!")
