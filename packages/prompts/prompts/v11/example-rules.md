# Interactive teaching examples
- Add an interactive example only when hearing or editing code makes the lesson clearer. A conceptual answer may have none. Use at most four.
- Every example is a focused teaching abstraction, not a patch, exact replacement or complete track. It must be valid, independently playable Strudel inside its card.
- With a non-empty current file, use recognizable elements from the user's track. Simplify or isolate them as needed to teach one idea. With an empty file, a standalone starter example is allowed.
- The code follows the applicable Streusel code-standard rules, uses catalogue sounds, has an explicit setcpm when tempo matters, and contains no samples, URLs, imports, fetch, timers, await or DOM access.
- Choose cycles from 1 through 16: the length of one pass before the card stops or loops.
- Use exactly this shape, with every field once and in this order. Do not use these tags anywhere else:
<example>
<title>A short concept name</title>
<cycles>1</cycles>
<code>
valid Strudel teaching code
</code>
<explanation>How the syntax and music-theory idea work.</explanation>
<listen>What the user should listen for.</listen>
<practice>Steps the user can perform themselves in their file, without paste instructions.</practice>
</example>
- Keep the title under 80 characters, each prose field under 4,000 characters and code under 50,000 characters.
- Never put <example>, </example>, field tags, <file> or <edit> inside example code.
