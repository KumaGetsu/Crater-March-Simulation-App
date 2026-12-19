with open('src/lib/designDocContent.ts', 'r') as f:
    text = f.read()

# Replace unescaped ``` with \`\`\` inside the template literal
text = text.replace('```\n                  [ Elder Ring: 8 Nodes ]\n              [ Adult Ring: 8 Nodes ]\n          [ Sub-Adult Ring: 8 Nodes ]\n      [ Juvenile Ring: 8 Nodes ]\n  ( Inner Circle: Egg / Hatchling Phase )\n```', 
                    '\\`\\`\\`\\n                  [ Elder Ring: 8 Nodes ]\\n              [ Adult Ring: 8 Nodes ]\\n          [ Sub-Adult Ring: 8 Nodes ]\\n      [ Juvenile Ring: 8 Nodes ]\\n  ( Inner Circle: Egg / Hatchling Phase )\\n\\`\\`\\`')

with open('src/lib/designDocContent.ts', 'w') as f:
    f.write(text)

