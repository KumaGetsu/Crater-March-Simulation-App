with open('src/types.ts', 'r') as f:
    text = f.read()

old_exp = """export type DinoExperience = {
  event: string;
  stat: string;
  change: number;
};"""

new_exp = """export type DinoExperience = {
  event: string;
  stat: string;
  change: number;
  time?: number;
};"""

if old_exp in text:
    text = text.replace(old_exp, new_exp)

with open('src/types.ts', 'w') as f:
    f.write(text)

print("Updated DinoExperience with optional time")
