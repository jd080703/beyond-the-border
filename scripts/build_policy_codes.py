"""Export 2022 DWRAP provision codes for the paired-country explorer.

Run with the same original workbook as build_data.py:
    python3 scripts/build_policy_codes.py --source /path/to/dwrap_index.xlsx
The labels and short definitions paraphrase the September 2024 Technical Guide,
sections 3–7. The workbook names the guide's docs_pay variable docs_fee.
"""

import argparse
import hashlib
import json
from pathlib import Path

from openpyxl import load_workbook


ROOT = Path(__file__).resolve().parents[1]
GUIDE = "https://datacatalogfiles.worldbank.org/ddh-published/0066171/2/DR0094307/DWRAP_Tech%20Guide_Sep2024.pdf"
GUARANTEE = ("No guarantee", "Guaranteed for people with recognized status only", "Guaranteed for everyone covered by the policy")
NO_YES = ("No provision", "Provision exists")
RESTRICTED = ("No provision", "Available with conditions", "Available without conditions")
FIELD_CODES = {
    "access": (8, [
        ("accept", "Subsidiary or humanitarian protection", ("No process specified", "A process is specified or referenced")),
        ("refoul", "Protection from forced return", ("The law explicitly allows forced return", "The law is ambiguous about forced return", "The law explicitly protects against forced return")),
        ("excl", "Exclusion from refugee status", ("Anyone can be denied status", "Exclusions go beyond the 1951 Convention", "Exclusions are limited to grounds in the 1951 Convention", "Status cannot be denied on exclusion grounds")),
        ("cease", "Ending refugee status", ("Recognition can be ended for anyone", "Grounds go beyond the 1951 Convention", "Grounds are limited to the 1951 Convention", "Recognition cannot be ended")),
        ("pend_rem", "Right to stay while a claim is pending", RESTRICTED),
        ("perm_rem", "Right to stay after recognition", ("No guaranteed right to stay", "Guaranteed subject to specified conditions for ending status", "Guaranteed without conditions")),
        ("unlaw_ent", "Exemption from prosecution for unlawful entry", ("No exemption", "Exempt, subject to additional entry restrictions", "Exempt without additional entry restrictions")),
        ("monitor", "Required government check-ins", ("Check-ins with both local and national officials, or more than once a year", "Check-ins with local or national officials, or less than once a year", "No check-ins required")),
        ("status_fam", "Extending status to family members", NO_YES),
        ("famre", "Family reunification", ("No guarantee", "Efforts guaranteed for immediate family", "Efforts guaranteed for immediate and extended family")),
        ("pers_stat", "Recognition of personal status and marriage rights", NO_YES),
        ("court", "Access to courts", ("No guarantee", "General access guaranteed", "Access guaranteed with legal assistance")),
        ("reason", "Reasons for a negative decision", ("No guarantee", "Right to a reasoned decision", "Right to reasons and additional legal recourse")),
        ("appeal", "Appeal of a negative decision", ("No right to appeal", "Right to appeal", "Right to appeal and to representation before an independent body or court")),
    ]),
    "services": (10, [
        ("elem_educ", "Primary or pre-primary education", GUARANTEE),
        ("high_educ", "Secondary and post-secondary education", ("No guarantee", "Secondary education guaranteed", "Secondary and post-secondary education guaranteed")),
        ("aff_act", "Affirmative action in education admissions", NO_YES),
        ("relg_educ", "Religious education", GUARANTEE),
        ("lang_train", "Language training", GUARANTEE),
        ("voc_train", "Vocational training", GUARANTEE),
        ("aid", "Humanitarian assistance", ("No provision", "Aid depends on living in a designated area", "Aid provided without conditions")),
        ("aid_type", "Types of humanitarian assistance", ("No aid", "Food, water or shelter materials", "Additional materials beyond food, water or shelter")),
        ("soc_sec", "Social security", ("No provision", "Depends on employment or designated residence", "Available without conditions")),
        ("health", "Access to health care", RESTRICTED),
        ("health_cost", "Health care fees", ("No access, or fees exceed those paid by legally resident noncitizens", "Nonzero fees on par with nationals or other noncitizens", "Free health care")),
        ("health_app", "Priority for applicants with health-related needs", ("No priority", "Priority for one category", "Priority for two or more categories")),
        ("health_rest", "Health-based admission restrictions", ("Formal medical examination required for entry or status", "Visual screening or medical history, with no formal exam", "No specified medical barriers to entry")),
    ]),
    "livelihoods": (12, [
        ("asset", "Transfer of movable property across borders", ("No guarantee", "Allowed for certain property types", "Allowed without restrictions")),
        ("asset_take", "Protection from seizure of property brought into the country", ("Any property or at least two specified categories can be seized", "One specified category can be seized", "Property cannot be seized")),
        ("asset_comp", "Compensation for seized property", ("No guaranteed compensation", "Compensation for some categories of property", "Compensation for all seized property, or seizure prohibited")),
        ("move_prop", "Ownership of movable property", NO_YES),
        ("immv_prop", "Ownership of land or buildings", ("No guarantee", "May own land or buildings", "May own both land and buildings")),
        ("intel_prop", "Intellectual property rights", NO_YES),
        ("lease", "Leasing land or buildings", ("No guarantee", "May lease land or buildings", "May lease both land and buildings")),
        ("land", "Land grants", ("No provision", "Land granted for a limited time or with conditions on use", "Land granted without conditions")),
        ("land_let", "Letting or subletting granted land", ("Prohibited or no land granted", "Allowed with conditions or permission", "Allowed without conditions")),
        ("employ", "Right to work", GUARANTEE),
        ("emp_self", "Self-employment or starting a business", GUARANTEE),
        ("emp_prof", "Access to qualified professions", GUARANTEE),
        ("emp_permit", "Work permit requirement", ("Paid permit required", "Free permit required", "No permit required")),
        ("emp_rest", "Other work restrictions", ("Two or more restrictions beyond any permit requirement", "One restriction beyond any permit requirement", "No restrictions beyond any permit requirement")),
        ("tax", "Tax obligations", ("Taxed generally or unconditionally", "Taxed if employed or earning income", "Not taxed")),
    ]),
    "movement": (13, [
        ("move", "Free-movement guarantee", GUARANTEE),
        ("move_cond", "Conditions on movement", ("No guarantee, or permission plus at least one other restriction", "Requires permission or has one other restriction", "Unconditional free movement")),
        ("camp", "Designated residence areas", ("Residence in designated areas is required", "Residence elsewhere is allowed with permission", "No designated areas are specified")),
        ("docs", "Travel and identity documents", GUARANTEE),
        ("docs_fee", "Document fees", ("Documents unavailable, or fees exceed those paid by legally resident noncitizens", "Nonzero fee on par with legally resident noncitizens", "Nonzero fee on par with nationals", "Free documents")),
    ]),
    "participation": (14, [
        ("citizen", "Path to citizenship", ("No path to citizenship or permanent residence", "Path to permanent residence only", "Path to citizenship")),
        ("cit_year", "Years of residence required for citizenship", ("No path, or 30 years or more", "15 to 29 years", "Fewer than 15 years")),
        ("cit_marr", "Citizenship through marriage", ("No path through marriage", "Only noncitizen women married to male nationals qualify", "Noncitizens of any gender married to nationals qualify")),
        ("cit_birth", "Citizenship for children born in the country", ("Children of noncitizens are ineligible", "Only children with one national parent are eligible", "All children of noncitizens born in the country may qualify")),
        ("cit_unacc", "Citizenship for unaccompanied minors", ("Ineligible", "Eligible only if adopted by nationals", "All unaccompanied minors are eligible")),
        ("pol_part", "Political participation", ("No provision", "Participation in special refugee or asylum-seeker bodies", "Participation in ordinary local, regional or national politics")),
        ("assoc", "Right to associate", ("No guarantee", "General right, or limited to unions and nonpolitical groups", "Participation in political and nonpolitical groups")),
    ]),
}


def build(source):
    published = json.loads((ROOT / "data/dwrap.json").read_text(encoding="utf-8"))
    source_hash = hashlib.sha256(source.read_bytes()).hexdigest()
    if source_hash != published["summary"]["sourceSha256"]:
        raise ValueError("Workbook does not match the source of the published scores")
    expected = {country["id"]: country for country in published["countries"]}
    codes = {}
    book = load_workbook(source, read_only=True, data_only=True)
    try:
        rows = book["Sheet1"].values
        columns = {name: index for index, name in enumerate(next(rows))}
        if sum(len(provisions) for _, provisions in FIELD_CODES.values()) != 54:
            raise ValueError("Expected exactly 54 raw provision definitions")
        for row in rows:
            country_id = row[columns["ccode"]]
            if row[columns["year"]] != 2022 or country_id in (998, 999):
                continue
            country = expected[country_id]
            if country_id in codes or country["name"] != row[columns["country"]]:
                raise ValueError(f"Unexpected 2022 row for {country_id}")
            values = {}
            for field, (_, provisions) in FIELD_CODES.items():
                if country["scores"][field] != row[columns[f"{field}_icw"]]:
                    raise ValueError(f"Field score mismatch for {country_id} / {field}")
                field_values = []
                for key, _, meanings in provisions:
                    code = row[columns[key]]
                    if code is not None and (type(code) is not int or not 0 <= code < len(meanings)):
                        raise ValueError(f"Unrecognized code {code!r} for {country_id} / {key}")
                    field_values.append(code)
                values[field] = field_values
            deployed_movement = [country["movementCodes"][key] for key, _, _ in FIELD_CODES["movement"][1]]
            if values["movement"] != deployed_movement:
                raise ValueError(f"Movement code mismatch for {country_id}")
            codes[country_id] = values
    finally:
        book.close()
    if codes.keys() != expected.keys():
        raise ValueError("2022 codes do not cover every country in the explorer")
    return {
        "year": 2022,
        "sourceSha256": source_hash,
        "fields": {key: {"source": f"{GUIDE}#page={page}", "provisions": provisions}
                   for key, (page, provisions) in FIELD_CODES.items()},
        "countries": dict(sorted(codes.items())),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    output = ROOT / "data/policy-codes-2022.json"
    payload = json.dumps(build(args.source), ensure_ascii=False, separators=(",", ":")) + "\n"
    if args.check:
        if output.read_text(encoding="utf-8") != payload:
            raise SystemExit("Policy codes differ from the current generated file")
    else:
        output.write_text(payload, encoding="utf-8")
    print(f"Verified 54 provisions for 198 entities in {output.name}")
