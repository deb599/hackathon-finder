"""Tags each hackathon with the kinds of work it is for.

A hackathon can have several categories, e.g. a "GTM hackathon" that asks
you to build an AI tool is both "sales" and "coding".
"""

import re

CATEGORIES = ["coding", "sales", "marketing", "content", "design", "business"]

# Words that point to each category. Matched on whole words, case-insensitive.
KEYWORDS = {
    "sales": [
        r"sales", r"gtm", r"go[- ]to[- ]market", r"revops", r"rev ?ops",
        r"revenue", r"outbound", r"prospecting", r"sdr", r"bdr",
        r"lead ?gen(eration)?", r"crm", r"cold (email|outreach)",
        r"business development", r"biz ?dev", r"selling",
    ],
    "marketing": [
        r"marketing", r"marketer", r"growth hack\w*", r"brand(ing)?",
        r"advertis\w*", r"ad[- ]?a[- ]?thon", r"adathon", r"campaigns?",
        r"seo", r"social media", r"influencer", r"demand gen\w*",
        r"copywriting", r"e-?commerce", r"d2c", r"public relations",
    ],
    "content": [
        r"content", r"creators?", r"creator economy", r"video", r"youtube",
        r"tiktok", r"reels?", r"instagram", r"podcasts?", r"storytelling",
        r"writing", r"writers?", r"blog(ging)?", r"newsletters?", r"film\w*",
        r"short[- ]form", r"ugc", r"media", r"journalism", r"music",
    ],
    "design": [
        r"design(ers?)?", r"ux", r"ui", r"figma", r"product design",
        r"graphic\w*", r"illustration", r"art", r"creative",
    ],
    "business": [
        r"case (study|competition|challenge)", r"business plan",
        r"ideathon", r"pitch(ing)?", r"startups?", r"entrepreneur\w*",
        r"founders?", r"product management", r"product managers?",
        r"consulting", r"strategy", r"b-?school", r"mba", r"venture",
        r"fintech", r"innovation challenge",
    ],
    "coding": [
        r"developers?", r"devs?", r"coding", r"code", r"programming",
        r"api", r"sdk", r"open[- ]source", r"github", r"software",
        r"machine learning", r"web3", r"blockchain", r"buildathon",
        r"agents?", r"llm", r"build (an|a|your) (app|tool|agent)",
    ],
}

# Devpost theme names that map straight to a category.
DEVPOST_THEMES = {
    "Design": "design",
    "Low/No Code": None,          # not a category, but makes it non-dev friendly
    "Beginner Friendly": None,
    "Social Good": None,
    "Music/Art": "content",
    "Lifehacks": None,
    "E-commerce/Retail": "marketing",
    "Productivity": None,
}

NON_DEV_THEMES = {"Design", "Low/No Code", "Beginner Friendly", "Music/Art"}

_PATTERNS = {
    cat: re.compile(r"\b(" + "|".join(words) + r")\b", re.IGNORECASE)
    for cat, words in KEYWORDS.items()
}


def categorize(text, themes=(), always=()):
    """Return the sorted list of categories that fit this hackathon.

    text:   title plus any description we have
    themes: Devpost theme names, if any
    always: categories to add no matter what (e.g. "coding" for Devpost)
    """
    found = set(always)
    for cat, pattern in _PATTERNS.items():
        if pattern.search(text or ""):
            found.add(cat)
    for theme in themes:
        cat = DEVPOST_THEMES.get(theme)
        if cat:
            found.add(cat)
    return [c for c in CATEGORIES if c in found]


def is_non_dev_friendly(categories, themes=()):
    """True when someone who doesn't code could take part."""
    if any(c != "coding" for c in categories):
        return True
    return any(t in NON_DEV_THEMES for t in themes)


STUDENT_ONLY = re.compile(
    r"\b(students? only|for (university |college |school )?students|"
    r"undergrad\w*|high school(ers)?|b-?school|campus|uni(versity)? students)\b",
    re.IGNORECASE,
)


def looks_student_only(text):
    return bool(STUDENT_ONLY.search(text or ""))
