# GFM tables

| Name   |Value| Note            |
|--------|:---:|----------------:|
| alpha  |  1  | first           |
|beta|2|second|
|   gamma   | 3 |   third  |

Left | Center | Right | None
:--- | :----: | ----: | ---
a | b | c | d
e|f|g|h

| Escapes | Code |
| ------- | ---- |
| a \| b | `x \| y` |
| \\ back | `` a`|`b `` |
| trailing \| | `\|` |

| Breaks | Inline |
| --- | --- |
| one<br>two | *em* and **strong** |
| one<br/>two<BR />three | [link](https://example.com) and ~~gone~~ |
| x<br >y | `code` ![img](i.png) &amp; &copy; |

| A | B | C |
|---|---|---|
| | b | |
|| only b ||
| short |
| x | y | z | extra |

> | In | Quote |
> |----|-------|
> | q1 | q2    |
>  | q3 | q4 |

- item before

  | In | List |
  | -- | ---- |
  | l1 | l2   |

- [ ] task with ~strike~ and www.example.com
- [x] done: see https://example.com/a_b and me@example.com

1. ordered
   | n | m |
   |:-:|:-:|
   | 1 | 2 |
