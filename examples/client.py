"""Optional live test using the Python MCP SDK.

Run with a Python environment containing the mcp package. Use --offline for a fixture-free handshake. Only a public CELEX
identifier leaves the machine. The Node server itself does not require Python.
"""
import asyncio
import os
import json
import sys
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def main():
    entry = Path(__file__).resolve().parents[1] / "src" / "server.mjs"
    network_keys = ("HTTPS_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS", "NODE_USE_ENV_PROXY")
    network = {k: os.environ[k] for k in network_keys if k in os.environ}
    params = StdioServerParameters(command="node", args=[str(entry)], env=network)
    async with stdio_client(params) as (reader, writer):
        async with ClientSession(reader, writer) as session:
            init = await session.initialize()
            print(init.serverInfo.name, init.protocolVersion)
            tools = await session.list_tools()
            print([tool.name for tool in tools.tools])
            assert [t.name for t in tools.tools] == ["eu_act", "fr_article", "fr_decision"]
            assert all(t.outputSchema["type"] == "object" for t in tools.tools)
            if "--offline" in sys.argv:
                result = await session.call_tool("fr_decision", {"reference": "00-00.000"})
                data = result.structuredContent
                assert result.isError and data["reason"] == "missing_credentials"
                assert json.loads(result.content[0].text) == data
                print(data["status"], data["evidence"])
                return
            result = await session.call_tool("eu_act", {"celex": "32016R0679"})
            data = result.structuredContent
            if result.isError or not data or data.get("evidence") != "metadata":
                print((data or {}).get("reason", "Missing structured output"))
                raise RuntimeError("No verified CELEX metadata. Check the provider.")
            assert json.loads(result.content[0].text) == data and data["celex"] == "32016R0679"
            print(data["celex"], data["work"], data["url"])


if __name__ == "__main__":
    asyncio.run(main())
