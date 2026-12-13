"""Optional live test using the Python MCP SDK.

Run with a Python environment containing the mcp package. Only a public CELEX
identifier leaves the machine. The Node server itself does not require Python.
"""
import asyncio
import os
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
            result = await session.call_tool("eu_act", {"celex": "32016R0679"})
            data = result.structuredContent
            if result.isError or not data or data.get("evidence") != "metadata":
                print((data or {}).get("reason", "Missing structured output"))
                raise RuntimeError("No verified CELEX metadata. Check the provider.")
            print(data["celex"], data["work"], data["url"])


if __name__ == "__main__":
    asyncio.run(main())
