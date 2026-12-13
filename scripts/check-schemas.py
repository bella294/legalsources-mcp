"""Offline schema checks. Optional arguments are paths to downloaded official schemas."""
import json
import os
import subprocess
import sys
from pathlib import Path
from urllib.parse import quote

from jsonschema import Draft202012Validator, validate

root = Path(__file__).resolve().parents[1]
registry = json.loads((root / "server.json").read_text())
if len(sys.argv) > 1:
    validate(registry, json.loads(Path(sys.argv[1]).read_text()))
    print("Registry schema OK")
protocol = json.loads(Path(sys.argv[2]).read_text()) if len(sys.argv) > 2 else None

meta = {"io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientCapabilities": {}}
args = {
    "eu_act": {"celex": "32016R0679"},
    "fr_article": {"code": "Code fictif", "number": "42", "date": "2020-03-04"},
    "fr_decision": {"reference": "00-00.000"},
}
article_id = "LEGIARTI000000000001"
decision = {"id": "a" * 24, "number": "00-00.000", "decision_date": "2021-01-01", "text": "Test."}
token = {"access_token": "fixture", "expires_in": 300}
head = {"vars": ["work", "celex"]}
row = {
    "work": {"type": "uri", "value": "http://publications.europa.eu/resource/cellar/00000000-0000-4000-8000-000000000001"},
    "celex": {"type": "literal", "datatype": "http://www.w3.org/2001/XMLSchema#string", "value": "32016R0679"},
}
scenarios = {
    "confirmed": [
        {"head": head, "results": {"bindings": [row]}}, token,
        {"totalArticleResultNumber": 1, "results": [{"sections": [
            {"extracts": [{"num": "42", "id": article_id}]}]}]},
        {"article": {"id": article_id, "num": "42", "texte": "<p>Exemple.</p>",
                     "dateDebut": "2020-01-01", "dateFin": "2020-05-01",
                     "textTitles": [{"titre": "Code fictif"}]}},
        {"total": 1, "results": [decision]}, decision
    ],
    "not_confirmed": [
        {"head": head, "results": {"bindings": []}}, token,
        {"totalArticleResultNumber": 0, "results": []}, {"total": 0, "results": []}
    ],
    "indeterminate": [None, None, None],
}
requests = [("server/discover", {}), ("tools/list", {})]
requests += [("tools/call", {"name": name, "arguments": values}) for name, values in args.items()]
frames = "".join(json.dumps({"jsonrpc": "2.0", "id": i, "method": method,
                            "params": {"_meta": meta, **params}}) + "\n"
                 for i, (method, params) in enumerate(requests))
for status, responses in scenarios.items():
    # Preload a fixed response queue before importing the server. No network access.
    stub = "const replies = " + json.dumps(responses) + """
    globalThis.fetch = async () => {
      const row = replies.shift();
      return row === null ? new Response(null, {status:429}) : Response.json(row);
    };"""
    child = subprocess.run(
        ["node", "--import", "data:text/javascript," + quote(stub), "src/server.mjs"],
        cwd=root, input=frames, text=True, capture_output=True, timeout=10, check=True,
        env={"PATH": os.environ["PATH"], "PISTE_CLIENT_ID": "fixture",
             "PISTE_CLIENT_SECRET": "fixture", "PISTE_JUDILIBRE_KEY_ID": "fixture"})
    messages = [json.loads(line) for line in child.stdout.splitlines()]
    assert len(messages) == len(requests) and not child.stderr
    by_id = {message["id"]: message["result"] for message in messages}
    if protocol:
        for message in messages:
            kind = {0: "Discover", 1: "ListTools"}.get(message["id"], "CallTool")
            schema = {"$defs": protocol["$defs"], "$ref": "#/$defs/" + kind + "ResultResponse"}
            Draft202012Validator(schema).validate(message)
    tools = {t["name"]: t for t in by_id[1]["tools"]}
    for i, (name, values) in enumerate(args.items(), 2):
        tool, result = tools[name], by_id[i]
        validate(values, tool["inputSchema"])
        data = result["structuredContent"]
        assert json.loads(result["content"][0]["text"]) == data
        assert data["status"] == status and result["isError"] == (status == "indeterminate")
        if status == "indeterminate":
            assert data["reason"] == "rate_limited" and data["retry_after_seconds"] == 60
        Draft202012Validator.check_schema(tool["outputSchema"])
        validator = Draft202012Validator(tool["outputSchema"])
        validator.validate(data)
        assert not validator.is_valid({**data, "evidence": "unknown"})
        if data["evidence"] != "api_text":
            assert not validator.is_valid({**data, "text": "Unexpected"})
        else:
            assert not validator.is_valid({k: v for k, v in data.items() if k != "sha256"})
    print(status, "OK for all three tools")
