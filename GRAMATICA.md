# A linguagem do guia — pseudocódigo em português

Este é o contrato do motor. Toda aula escreve pseudocódigo **exatamente** nesta gramática, e o
mesmo programa roda (a) no interpretador da página e (b) na linha de comando, com o mesmo resultado.

O motor de referência é `tools/logica.js` (Node, sem dependências). A saída dele **é** a verdade:
não existe "simulação" aqui — é o interpretador que executa o programa do leitor.

## 1. Arquivo

- Extensão **`.alg`**, texto UTF-8.
- Um comando por linha. Linha em branco é ignorada.
- Comentário: `//` até o fim da linha.
- Maiúsculas/minúsculas **não** importam nas palavras-chave (`SE` = `se`), mas **importam** em nomes
  de variáveis (`total` ≠ `Total`) e dentro de textos.

## 2. Valores e tipos

| tipo | como se escreve | exemplos |
|---|---|---|
| número inteiro | dígitos | `0`, `7`, `-3` |
| número real | dígitos com ponto | `3.5`, `-0.25`, `49.90` |
| texto | entre aspas duplas | `"Ana"`, `"São Paulo"`, `"linha\noutra"` |
| lógico | `verdadeiro` / `falso` | `verdadeiro` |
| lista | colchetes | `[1, 2, 3]`, `["pão", "leite"]` |
| nulo | `nulo` | `nulo` |

- A **vírgula decimal não existe** no código: escreve-se `3.5`, nunca `3,5` (vírgula separa
  argumentos).
- `\n` dentro do texto vira quebra de linha; `\"` vira aspas; `\\` vira barra.

## 3. Variáveis

```
nome = "Ana"
idade = 28
preco = 49.90
pronto = falso
```

- Não precisa declarar: o primeiro `=` cria a variável.
- Nome de variável: letra ou `_`, seguido de letras, números ou `_`, **sem acento e sem espaço**.
- Redeclarar o tipo é permitido (`x = 1` e depois `x = "um"`), mas o guia ensina a não fazer isso.

## 4. Operadores

| grupo | operadores | observação |
|---|---|---|
| aritmética | `+` `-` `*` `/` `%` | `/` sempre real (`7 / 2` = `3.5`); `%` é o resto (`7 % 2` = `1`) |
| comparação | `==` `!=` `>` `>=` `<` `<=` | devolvem lógico |
| lógica | `e` `ou` `nao` | curto-circuito |
| texto | `+` | concatena: `"Olá, " + nome` |
| acesso | `lista[0]` | índice começa em **0** |

`7 / 2` dá `3.5` — não existe divisão inteira implícita. Para "quantos grupos inteiros", usa-se
`(a - a % b) / b` ou a função `inteiro(a / b)`, que a aula de divisão ensina.

## 5. Saída e entrada

```
escreva("Olá, ", nome)
escreva("Total: ", total)
escreval("uma linha")
```

- `escreva(...)` imprime os argumentos **um atrás do outro, sem separador** e **sem** quebra de linha.
- `escreval(...)` imprime igual e **pula uma linha** no fim.
- Sem argumento: `escreval()` só pula a linha.
- Número real é impresso com o ponto e sem zeros sobrando: `3.5`, `49.9`, `7`.
- Lógico é impresso como `verdadeiro` / `falso`; nulo como `nulo`; lista como `[1, 2, 3]`.

```
leia(idade)
leia(nome)
```

- `leia(variavel)` lê **uma linha** da entrada e guarda na variável.
- Se a variável já for número, o texto lido é convertido em número; se não der, o programa para com
  erro (`Erro de entrada na linha N: "abc" não é um número`).
- Quando a entrada acaba, `leia` devolve `nulo` (o guia ensina a testar com `nulo`).

## 6. Condição

```
se idade >= 18 entao
  escreval("maior de idade")
senao se idade >= 12 entao
  escreval("adolescente")
senao
  escreval("criança")
fimse
```

- `senao se` (também aceito: `senao se`, nunca `elif`).
- O bloco termina em `fimse`.
- A indentação é **livre**, mas o guia usa 2 espaços e explica por quê.

## 7. Repetições

```
enquanto total < 10 faca
  total = total + 1
fimenquanto
```

```
para i de 1 ate 10 faca
  escreval(i)
fimpara
```

```
para i de 10 ate 1 passo -1 faca
  escreval(i)
fimpara
```

- `para` inclui **os dois extremos** (1 até 10 = 10 repetições).
- `passo` é opcional; sem ele, vale `1`; pode ser negativo.
- O contador do `para` **não** pode ser alterado dentro do laço (erro didático proposital).

## 8. Funções

```
funcao soma(a, b)
  retorne a + b
fimfuncao

escreval(soma(2, 3))
```

- `retorne expr` encerra a função e devolve o valor.
- Função sem `retorne` devolve `nulo`.
- Só existe o que foi definido antes de ser usado (o guia explica o motivo).
- **Sem recursão no nível 1**; recursão entra no nível 2, e o motor suporta (limite de 1.000
  chamadas, com erro claro ao estourar).

## 9. Listas, textos e funções prontas

```
frutas = ["pão", "leite", "café"]
escreval(frutas[0])          // pão
escreval(tamanho(frutas))    // 3
acrescente(frutas, "manteiga")

nome = "ana paula"
escreval(maiusculo(nome))            // ANA PAULA
escreval(pedaco(nome, 0, 3))         // ana
escreval(junta(frutas, ", "))        // pão, leite, café, manteiga
escreval(separa("a,b,c", ","))       // ["a", "b", "c"]
escreval(contem(nome, "paula"))      // verdadeiro
```

Funções prontas do motor:

| função | devolve |
|---|---|
| `tamanho(lista)` / `tamanho(texto)` | quantidade de itens / de caracteres |
| `acrescente(lista, valor)` | a própria lista, com o valor no fim |
| `remova(lista, indice)` | a própria lista, sem o item daquele índice |
| `inteiro(x)` | parte inteira do número |
| `real(x)` | o número como real |
| `texto(x)` | o valor como texto (`texto(42)` = `"42"`) |
| `numero(x)` | o texto como número (erro se não for número) |
| `abs(x)`, `max(a, b)`, `min(a, b)`, `arredonde(x)` | como o nome diz |
| `sorteie(min, max)` | inteiro aleatório entre min e max (inclusive) |
| `maiusculo(texto)` / `minusculo(texto)` | o texto em MAIÚSCULAS / minúsculas, **com acento** (`"são"` → `"SÃO"`) |
| `pedaco(texto, inicio, fim)` | o pedaço do índice `inicio` até `fim - 1` (`pedaco("Guia Lógica", 0, 4)` = `"Guia"`) |
| `junta(lista, separador)` | um texto só, com o separador entre os itens (`junta(["a", "b"], "-")` = `"a-b"`) |
| `separa(texto, separador)` | a lista dos pedaços (`separa("a,b", ",")` = `["a", "b"]`; `separa("a", ",")` = `["a"]`) |
| `contem(texto, pedaco)` | `verdadeiro` se o pedaço aparece no texto, `falso` se não |

Detalhes que as aulas de texto usam:

- **O índice começa em 0**, como nas listas: `pedaco("abc", 1, 3)` = `"bc"`. O `fim` pode ser
  `tamanho(texto)` e `pedaco(t, 0, 0)` = `""` (pedaço vazio).
- `pedaco` **avisa em vez de cortar calado**: índice negativo, `fim` maior que o tamanho ou
  `inicio` depois do `fim` param o programa com `Erro na linha N: pedaco: ...`.
- `separa` com separador vazio devolve uma letra por item: `separa("abc", "")` = `["a", "b", "c"]`.
- `junta` e `separa` são inversos: `junta(separa(t, ","), ",")` devolve `t`.
- `contem` diferencia maiúscula de minúscula: `contem("São Paulo", "são")` = `falso`.
- Essas funções esperam **texto** (e `junta` espera uma **lista**): receber número, lógico, lista ou
  nulo para o programa com erro claro — `Erro na linha N: maiusculo espera um texto, e recebeu 42`.

## 10. Erros que o motor produz (didáticos, com número da linha)

| erro | quando |
|---|---|
| `Erro de sintaxe na linha N: ...` | falta `entao`, `faca`, `fimse`, parêntese, aspas |
| `Erro na linha N: a variável "x" não existe` | usou antes de criar |
| `Erro na linha N: divisão por zero` | `/ 0` ou `% 0` |
| `Erro na linha N: índice 3 fora da lista (tamanho 3)` | acesso além do fim |
| `Erro na linha N: "abc" não é um número` | `numero("abc")` ou `leia` em variável numérica |
| `Erro na linha N: o contador do "para" não pode ser alterado` | atribuição ao contador |
| `Erro na linha N: chamadas demais (mais de 1.000)` | recursão sem parada |
| `Erro na linha N: maiusculo espera um texto, e recebeu 42` | função de texto com valor do tipo errado |
| `Erro na linha N: pedaco: o fim (9) passou do tamanho do texto (3)` | `pedaco` com início/fim fora do texto |

## 11. Linha de comando (é daqui que saem os `pre.term` do guia)

```bash
logica programa.alg                  # roda o programa (o leia() lê o stdin)
logica programa.alg --digitar "Ana"  # responde ao leia() sem olhar o stdin (tem prioridade)
logica -e 'escreval("oi")'           # roda direto da linha
logica --testar programa.alg         # modo do testador: mostra a saída e o código de saída
```

O `leia()` lê o **stdin**, uma linha por vez:

```bash
printf '7\n9\n' | logica media.alg                            # leia recebe 7 e depois 9
logica media.alg < respostas.txt                               # o mesmo, vindo de um arquivo
printf '7\n9\n' | script -qc "logica media.alg" /dev/null     # num pty, com o eco do terminal
```

- Num **pipe** ou arquivo, as linhas chegam prontas; ao acabar, `leia` devolve `nulo`.
- Num **pty** (`script -qc`), o que o leitor digita é ecoado pelo terminal — é essa a
  transcrição que vira `pre.term`, então nada a fazer além de rodar assim.
- Num **terminal** sem redirecionamento, o `leia` espera a linha ser digitada (`Ctrl-D`
  encerra a entrada e devolve `nulo`); programa sem `leia` nunca toca no stdin.
- `--digitar` continua mandando: quando ele existe, o stdin nem é lido (é o modo
  determinístico usado pelos testes).

A saída sai **na hora**: cada `escreva`/`escreval` é escrito assim que roda, e só então o
`leia` espera a linha. É isso que faz a transcrição ficar igual à tela de quem roda:

```
Número: 7
Outro: 9
soma: 16
```

(O eco do `7` e do `9` é do terminal.) `--json` é a exceção: ele devolve a saída inteira na
string `saida`, numa linha só. No navegador e no `executar()` a saída também continua sendo
a string acumulada.

Ao gravar essa transcrição, mande uma linha por vez (como quem digita). Se o pipe despejar
tudo de uma vez, o terminal ecoa as linhas antes de o programa acordar e a ordem sai errada:
o eco é do terminal, não do programa. Exemplo com ritmo:

```bash
(sleep 0.6; printf '7\n'; sleep 0.4; printf '9\n') | script -qc "logica media.alg" /dev/null
```

Saída de erro vai para o `stderr` e o código de saída é `1`.

## 12. O que NÃO existe (de propósito)

`while`, `for`, `if`, `else`, `print`, `console.log`, `input`, `==` como atribuição, `{ }`, `;`,
`#` como comentário, `:=`, `<-`. Quem vem de outra linguagem estranha — e o guia explica por quê:
aqui a palavra é a portuguesa.
