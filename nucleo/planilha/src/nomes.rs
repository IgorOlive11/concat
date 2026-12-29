//! Formula em portugues. O motor guarda tudo em ingles, como o proprio arquivo do Excel; a troca acontece
//! so na entrada e na saida. Quem escreve em ingles tambem e entendido.

/// (portugues, ingles), como o Excel em portugues mostra.
#[rustfmt::skip]
const NOMES: &[(&str, &str)] = &[
    ("SOMA", "SUM"), ("MÉDIA", "AVERAGE"), ("MÍNIMO", "MIN"), ("MÁXIMO", "MAX"), ("CONT.NÚM", "COUNT"), ("CONT.VALORES", "COUNTA"),
    ("CONTAR.VAZIO", "COUNTBLANK"), ("CONT.SE", "COUNTIF"), ("CONT.SES", "COUNTIFS"), ("SOMASE", "SUMIF"), ("SOMASES", "SUMIFS"),
    ("MÉDIASE", "AVERAGEIF"), ("MÉDIASES", "AVERAGEIFS"), ("MÁXIMOSES", "MAXIFS"), ("MÍNIMOSES", "MINIFS"),
    ("SE", "IF"), ("SES", "IFS"), ("E", "AND"), ("OU", "OR"), ("XOR", "XOR"), ("NÃO", "NOT"), ("SEERRO", "IFERROR"), ("SENÃODISP", "IFNA"), ("PARÂMETRO", "SWITCH"),
    ("VERDADEIRO", "TRUE"), ("FALSO", "FALSE"),
    ("PROCV", "VLOOKUP"), ("PROCH", "HLOOKUP"), ("PROCX", "XLOOKUP"), ("PROC", "LOOKUP"), ("ÍNDICE", "INDEX"), ("CORRESP", "MATCH"), ("CORRESPX", "XMATCH"),
    ("ESCOLHER", "CHOOSE"), ("DESLOC", "OFFSET"), ("INDIRETO", "INDIRECT"), ("ENDEREÇO", "ADDRESS"), ("LIN", "ROW"), ("COL", "COLUMN"), ("LINS", "ROWS"), ("COLS", "COLUMNS"),
    ("TRANSPOR", "TRANSPOSE"), ("FILTRO", "FILTER"), ("CLASSIFICAR", "SORT"), ("CLASSIFICARPOR", "SORTBY"), ("ÚNICO", "UNIQUE"), ("SEQUÊNCIA", "SEQUENCE"), ("HIPERLINK", "HYPERLINK"),
    ("ÁREAS", "AREAS"), ("FÓRMULATEXTO", "FORMULATEXT"),
    ("ARRED", "ROUND"), ("ARREDONDAR.PARA.CIMA", "ROUNDUP"), ("ARREDONDAR.PARA.BAIXO", "ROUNDDOWN"), ("INT", "INT"), ("TRUNCAR", "TRUNC"), ("TETO", "CEILING"), ("TETO.MAT", "CEILING.MATH"),
    ("ARREDMULTB", "FLOOR"), ("ARREDMULTB.MAT", "FLOOR.MATH"), ("MARRED", "MROUND"), ("RESTO", "MOD"), ("QUOCIENTE", "QUOTIENT"), ("PAR", "EVEN"), ("ÍMPAR", "ODD"),
    ("ABS", "ABS"), ("SINAL", "SIGN"), ("RAIZ", "SQRT"), ("POTÊNCIA", "POWER"), ("EXP", "EXP"), ("LN", "LN"), ("LOG", "LOG"), ("LOG10", "LOG10"), ("PI", "PI"),
    ("MULT", "PRODUCT"), ("SOMARPRODUTO", "SUMPRODUCT"), ("SOMAQUAD", "SUMSQ"), ("SUBTOTAL", "SUBTOTAL"), ("AGREGAR", "AGGREGATE"), ("FATORIAL", "FACT"), ("COMBIN", "COMBIN"), ("PERMUT", "PERMUT"),
    ("MDC", "GCD"), ("MMC", "LCM"), ("ALEATÓRIO", "RAND"), ("ALEATÓRIOENTRE", "RANDBETWEEN"), ("MATRIZALEATÓRIA", "RANDARRAY"),
    ("SEN", "SIN"), ("COS", "COS"), ("TAN", "TAN"), ("ASEN", "ASIN"), ("ACOS", "ACOS"), ("ATAN", "ATAN"), ("ATAN2", "ATAN2"), ("GRAUS", "DEGREES"), ("RADIANOS", "RADIANS"),
    ("MATRIZ.MULT", "MMULT"), ("MATRIZ.INVERSO", "MINVERSE"), ("MATRIZ.DETERM", "MDETERM"), ("ROMANO", "ROMAN"), ("ARÁBICO", "ARABIC"), ("CONVERTER", "CONVERT"),
    ("MED", "MEDIAN"), ("MODO.ÚNICO", "MODE.SNGL"), ("MODO", "MODE"), ("MAIOR", "LARGE"), ("MENOR", "SMALL"), ("ORDEM", "RANK"), ("ORDEM.EQ", "RANK.EQ"), ("ORDEM.MÉD", "RANK.AVG"),
    ("DESVPAD", "STDEV"), ("DESVPAD.A", "STDEV.S"), ("DESVPAD.P", "STDEV.P"), ("VAR", "VAR"), ("VAR.A", "VAR.S"), ("VAR.P", "VAR.P"), ("DESV.MÉDIO", "AVEDEV"),
    ("PERCENTIL", "PERCENTILE"), ("PERCENTIL.INC", "PERCENTILE.INC"), ("PERCENTIL.EXC", "PERCENTILE.EXC"), ("QUARTIL", "QUARTILE"), ("QUARTIL.INC", "QUARTILE.INC"), ("QUARTIL.EXC", "QUARTILE.EXC"),
    ("ORDEM.PORCENTUAL", "PERCENTRANK"), ("ORDEM.PORCENTUAL.INC", "PERCENTRANK.INC"), ("MÉDIA.INTERNA", "TRIMMEAN"), ("MÉDIA.GEOMÉTRICA", "GEOMEAN"), ("MÉDIA.HARMÔNICA", "HARMEAN"),
    ("CORREL", "CORREL"), ("INCLINAÇÃO", "SLOPE"), ("INTERCEPÇÃO", "INTERCEPT"), ("RQUAD", "RSQ"), ("PREVISÃO", "FORECAST"), ("PREVISÃO.LINEAR", "FORECAST.LINEAR"), ("TENDÊNCIA", "TREND"), ("CRESCIMENTO", "GROWTH"), ("PROJ.LIN", "LINEST"), ("FREQUÊNCIA", "FREQUENCY"),
    ("MÁXIMOA", "MAXA"), ("MÍNIMOA", "MINA"), ("MÉDIAA", "AVERAGEA"), ("INT.CONFIANÇA", "CONFIDENCE"), ("DIST.NORM.N", "NORM.DIST"), ("INV.NORM.N", "NORM.INV"),
    ("HOJE", "TODAY"), ("AGORA", "NOW"), ("DATA", "DATE"), ("DATA.VALOR", "DATEVALUE"), ("TEMPO", "TIME"), ("VALOR.TEMPO", "TIMEVALUE"), ("ANO", "YEAR"), ("MÊS", "MONTH"), ("DIA", "DAY"),
    ("HORA", "HOUR"), ("MINUTO", "MINUTE"), ("SEGUNDO", "SECOND"), ("DIA.DA.SEMANA", "WEEKDAY"), ("NÚMSEMANA", "WEEKNUM"), ("NÚMSEMANAISO", "ISOWEEKNUM"), ("DATAM", "EDATE"), ("FIMMÊS", "EOMONTH"),
    ("DATADIF", "DATEDIF"), ("DIAS", "DAYS"), ("DIAS360", "DAYS360"), ("DIATRABALHO", "WORKDAY"), ("DIATRABALHO.INTL", "WORKDAY.INTL"), ("DIATRABALHOTOTAL", "NETWORKDAYS"), ("DIATRABALHOTOTAL.INTL", "NETWORKDAYS.INTL"), ("FRAÇÃOANO", "YEARFRAC"),
    ("CONCAT", "CONCAT"), ("CONCATENAR", "CONCATENATE"), ("UNIRTEXTO", "TEXTJOIN"), ("ESQUERDA", "LEFT"), ("DIREITA", "RIGHT"), ("EXT.TEXTO", "MID"), ("NÚM.CARACT", "LEN"),
    ("MAIÚSCULA", "UPPER"), ("MINÚSCULA", "LOWER"), ("PRI.MAIÚSCULA", "PROPER"), ("ARRUMAR", "TRIM"), ("TIRAR", "CLEAN"), ("SUBSTITUIR", "SUBSTITUTE"), ("MUDAR", "REPLACE"),
    ("PROCURAR", "FIND"), ("LOCALIZAR", "SEARCH"), ("TEXTO", "TEXT"), ("VALOR", "VALUE"), ("VALORNUMÉRICO", "NUMBERVALUE"), ("REPT", "REPT"), ("EXATO", "EXACT"), ("CARACT", "CHAR"), ("CÓDIGO", "CODE"),
    ("CARACTUNI", "UNICHAR"), ("DEF.NÚM.DEC", "FIXED"), ("MOEDA", "DOLLAR"), ("T", "T"), ("N", "N"), ("TEXTOANTES", "TEXTBEFORE"), ("TEXTODEPOIS", "TEXTAFTER"), ("DIVIDIRTEXTO", "TEXTSPLIT"),
    ("ÉCÉL.VAZIA", "ISBLANK"), ("ÉERRO", "ISERR"), ("ÉERROS", "ISERROR"), ("É.NÃO.DISP", "ISNA"), ("ÉNÚM", "ISNUMBER"), ("ÉTEXTO", "ISTEXT"), ("É.NÃO.TEXTO", "ISNONTEXT"), ("ÉLÓGICO", "ISLOGICAL"),
    ("ÉREF", "ISREF"), ("ÉFÓRMULA", "ISFORMULA"), ("ÉPAR", "ISEVEN"), ("ÉIMPAR", "ISODD"), ("NÃO.DISP", "NA"), ("TIPO", "TYPE"), ("TIPO.ERRO", "ERROR.TYPE"), ("CÉL", "CELL"), ("INFORMAÇÃO", "INFO"), ("PLAN", "SHEET"), ("PLANS", "SHEETS"),
    ("PGTO", "PMT"), ("IPGTO", "IPMT"), ("PPGTO", "PPMT"), ("VP", "PV"), ("VF", "FV"), ("TAXA", "RATE"), ("NPER", "NPER"), ("VPL", "NPV"), ("TIR", "IRR"), ("XVPL", "XNPV"), ("XTIR", "XIRR"), ("MTIR", "MIRR"),
    ("DPD", "SLN"), ("SDA", "SYD"), ("BD", "DB"), ("BDD", "DDB"), ("EFETIVA", "EFFECT"), ("NOMINAL", "NOMINAL"), ("PGTOCAPACUM", "CUMPRINC"), ("PGTOJURACUM", "CUMIPMT"), ("VFPLANO", "FVSCHEDULE"),
    ("BDSOMA", "DSUM"), ("BDMÉDIA", "DAVERAGE"), ("BDCONTAR", "DCOUNT"), ("BDMÁX", "DMAX"), ("BDMÍN", "DMIN"), ("BDEXTRAIR", "DGET"),
    ("BINADEC", "BIN2DEC"), ("DECABIN", "DEC2BIN"), ("DECAHEX", "DEC2HEX"), ("HEXADEC", "HEX2DEC"),
    ("EMPILHARV", "VSTACK"), ("EMPILHARH", "HSTACK"), ("PEGAR", "TAKE"), ("DESCARTAR", "DROP"), ("ESCOLHERCOLS", "CHOOSECOLS"), ("ESCOLHERLINS", "CHOOSEROWS"), ("PARACOL", "TOCOL"), ("PARALIN", "TOROW"),
    ("LET", "LET"), ("LAMBDA", "LAMBDA"), ("MAPA", "MAP"), ("REDUZIR", "REDUCE"), ("INFODADOSTABELADINÂMICA", "GETPIVOTDATA"),
];
const ERROS: &[(&str, &str)] = &[
    ("#VALOR!", "#VALUE!"),
    ("#NOME?", "#NAME?"),
    ("#N/D", "#N/A"),
    ("#NÚM!", "#NUM!"),
    ("#NULO!", "#NULL!"),
    ("#DESPEJAR!", "#SPILL!"),
    ("#CÁLCULO!", "#CALC!"),
];
fn sem_acento(t: &str) -> String {
    t.chars()
        .flat_map(char::to_uppercase)
        .map(|c| match c {
            'Á' | 'À' | 'Â' | 'Ã' => 'A',
            'É' | 'Ê' => 'E',
            'Í' => 'I',
            'Ó' | 'Ô' | 'Õ' => 'O',
            'Ú' | 'Ü' => 'U',
            'Ç' => 'C',
            c => c,
        })
        .collect()
}
/// Nome em ingles de uma funcao escrita em portugues, com ou sem acento.
pub fn ingles(nome: &str) -> Option<&'static str> {
    let n = sem_acento(nome);
    NOMES.iter().find(|(p, _)| sem_acento(p) == n).map(|x| x.1)
}
pub fn portugues(nome: &str) -> Option<&'static str> {
    NOMES.iter().find(|(_, e)| e.eq_ignore_ascii_case(nome)).map(|x| x.0)
}
/// O erro de uma celula, como o Excel em portugues escreve.
pub fn erro(t: &str) -> &str {
    ERROS.iter().find(|(_, e)| *e == t).map_or(t, |x| x.0)
}

#[derive(Debug, PartialEq)]
pub(crate) enum Peca<'a> {
    /// Texto entre aspas, nome de folha ou coluna de tabela: passa como esta.
    Crua(&'a str),
    Nome(&'a str),
    Numero(&'a str),
    Outro(char),
}
/// Separa uma formula em pedacos. `virgula`: a virgula entre dois algarismos e parte do numero.
pub(crate) fn pecas(t: &str, virgula: bool) -> Vec<Peca<'_>> {
    let (mut v, mut i) = (vec![], 0);
    let resto = |i: usize| t[i..].chars();
    while let Some(c) = resto(i).next() {
        let de = i;
        if c == '"' || c == '\'' {
            i += 1;
            while let Some(x) = resto(i).next() {
                i += x.len_utf8();
                if x == c {
                    if resto(i).next() != Some(c) {
                        break;
                    }
                    i += 1;
                }
            }
            v.push(Peca::Crua(&t[de..i]));
        } else if c == '[' {
            let mut fundo = 0;
            while let Some(x) = resto(i).next() {
                i += x.len_utf8();
                fundo += i32::from(x == '[') - i32::from(x == ']');
                if fundo == 0 {
                    break;
                }
            }
            v.push(Peca::Crua(&t[de..i]));
        } else if c == '#' {
            i += 1;
            while let Some(x) = resto(i).next().filter(|x| x.is_alphanumeric() || *x == '/') {
                i += x.len_utf8();
            }
            if let Some(x) = resto(i).next().filter(|x| matches!(x, '!' | '?')) {
                i += x.len_utf8();
            }
            v.push(Peca::Nome(&t[de..i]));
        } else if c.is_ascii_digit() || (c == '.' && resto(i + 1).next().is_some_and(|x| x.is_ascii_digit())) {
            let mut ponto = false;
            while let Some(x) = resto(i).next() {
                let segue = resto(i + x.len_utf8()).next().is_some_and(|y| y.is_ascii_digit());
                let parte = x == '.' || (virgula && x == ',' && segue);
                if x.is_ascii_digit() || (parte && !ponto) {
                    ponto |= parte;
                } else if matches!(x, 'e' | 'E') && resto(i + 1).next().is_some_and(|y| y.is_ascii_digit() || matches!(y, '+' | '-')) {
                    i += 1;
                } else {
                    break;
                }
                i += x.len_utf8();
            }
            v.push(Peca::Numero(&t[de..i]));
        } else if c.is_alphabetic() || matches!(c, '_' | '$') {
            while let Some(x) = resto(i).next().filter(|x| x.is_alphanumeric() || matches!(x, '_' | '$' | '.')) {
                i += x.len_utf8();
            }
            v.push(Peca::Nome(&t[de..i]));
        } else {
            i += c.len_utf8();
            v.push(Peca::Outro(c));
        }
    }
    v
}
fn chama(v: &[Peca], i: usize) -> bool {
    v[i + 1..].iter().find(|p| !matches!(p, Peca::Outro(' '))) == Some(&Peca::Outro('('))
}

/// `=SOMA(A1;1,5)` vira `=SUM(A1,1.5)`. Texto que nao e formula volta igual.
pub fn para_motor(texto: &str) -> String {
    let Some(corpo) = texto.strip_prefix('=') else {
        return texto.into();
    };
    // Sem ponto e virgula e so com funcao em ingles, a virgula separa: a pessoa colou uma formula em ingles.
    let v = pecas(corpo, false);
    let nomes = || {
        v.iter()
            .enumerate()
            .filter_map(|(i, p)| if let Peca::Nome(n) = p { chama(&v, i).then_some(*n) } else { None })
    };
    let em_ingles = !v.contains(&Peca::Outro(';'))
        && nomes().next().is_some()
        && nomes().all(|n| portugues(n).is_some_and(|p| !p.eq_ignore_ascii_case(n)) || ingles(n).is_none());
    let v = pecas(corpo, !em_ingles);
    let (mut r, mut chaves) = (String::from("="), 0);
    for (i, p) in v.iter().enumerate() {
        match p {
            Peca::Crua(t) => r.push_str(t),
            Peca::Numero(t) => r.push_str(&t.replace(',', ".")),
            Peca::Nome(n) => {
                let troca = if n.starts_with('#') {
                    ERROS.iter().find(|(p, _)| sem_acento(p) == sem_acento(n)).map(|x| x.1)
                } else if chama(&v, i) || matches!(sem_acento(n).as_str(), "VERDADEIRO" | "FALSO") {
                    // Nome que existe nas duas linguas com sentidos diferentes vale em portugues.
                    if em_ingles { None } else { ingles(n) }
                } else {
                    None
                };
                r.push_str(troca.unwrap_or(n));
            }
            Peca::Outro(c) => {
                chaves += i32::from(*c == '{') - i32::from(*c == '}');
                r.push(match c {
                    ';' if chaves == 0 => ',',
                    '\\' if chaves > 0 => ',',
                    c => *c,
                });
            }
        }
    }
    if em_ingles {
        r
    } else {
        format!("={}", crate::molde::para_motor(&r[1..]))
    }
}
/// O caminho de volta: o que a pessoa ve na barra de formula.
pub fn para_pessoa(texto: &str) -> String {
    let Some(corpo) = texto.strip_prefix('=') else {
        return texto.into();
    };
    let v = pecas(corpo, false);
    let (mut r, mut chaves) = (String::from("="), 0);
    for (i, p) in v.iter().enumerate() {
        match p {
            Peca::Crua(t) => r.push_str(t),
            Peca::Numero(t) => r.push_str(&t.replace('.', ",")),
            Peca::Nome(n) if n.starts_with('#') => r.push_str(erro(n)),
            Peca::Nome(n) if chama(&v, i) || matches!(*n, "TRUE" | "FALSE") => {
                r.push_str(portugues(n.trim_start_matches("_xlfn.").trim_start_matches("_xlws.")).unwrap_or(n));
            }
            Peca::Nome(n) => r.push_str(n),
            Peca::Outro(c) => {
                chaves += i32::from(*c == '{') - i32::from(*c == '}');
                r.push(match c {
                    ',' if chaves > 0 => '\\',
                    ',' => ';',
                    c => *c,
                });
            }
        }
    }
    format!("={}", crate::molde::para_pessoa(&r[1..]))
}
/// Todos os nomes, para completar enquanto a pessoa digita.
pub fn todos() -> impl Iterator<Item = (&'static str, &'static str)> {
    NOMES.iter().copied()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn vai_e_volta() {
        for (pt, en) in [
            ("=SOMA(A1:A3;1,5)", "=SUM(A1:A3,1.5)"),
            ("=SE(A1>=1,5;\"a;b, c\";VERDADEIRO)", "=IF(A1>=1.5,\"a;b, c\",TRUE)"),
            (
                "=PROCV(A2;'Minha, folha'!$A$1:$C$9;3;FALSO)",
                "=VLOOKUP(A2,'Minha, folha'!$A$1:$C$9,3,FALSE)",
            ),
            (
                "=SOMASES(Tabela1[Total; geral];Tabela1[Mês];\">3\")",
                "=SUMIFS(Tabela1[Total; geral],Tabela1[Mês],\">3\")",
            ),
            ("=SOMA({1\\2;3\\4})", "=SUM({1,2;3,4})"),
            ("=SEERRO(1/0;#N/D)", "=IFERROR(1/0,#N/A)"),
            ("=A1*2,5e3+B2", "=A1*2.5e3+B2"),
            ("=DIA(HOJE())", "=DAY(TODAY())"),
            ("=E(A1;OU(B1;NÃO(C1)))", "=AND(A1,OR(B1,NOT(C1)))"),
        ] {
            assert_eq!(para_motor(pt), en);
            assert_eq!(para_pessoa(en), pt);
        }
    }
    #[test]
    fn entende_o_que_a_pessoa_escreve() {
        for (t, en) in [
            ("=soma(a1;b1)", "=SUM(a1,b1)"),
            ("=media(A1:A3)", "=AVERAGE(A1:A3)"),
            ("=SUM(A1,B1)", "=SUM(A1,B1)"),
            ("=SUM(1,2)", "=SUM(1,2)"),
            ("=ROUND(1.5,1)", "=ROUND(1.5,1)"),
            ("=SOMA(1,2)", "=SUM(1.2)"),
            ("=1,5+1", "=1.5+1"),
            ("oi; tudo, bem", "oi; tudo, bem"),
            ("=SE(A1;1;2", "=IF(A1,1,2"),
        ] {
            assert_eq!(para_motor(t), en, "{t}");
        }
    }
    #[test]
    fn nenhum_nome_repetido() {
        let mut v: Vec<_> = NOMES.iter().map(|x| sem_acento(x.0)).collect();
        v.sort();
        let n = v.len();
        v.dedup();
        assert_eq!(n, v.len());
    }
}
