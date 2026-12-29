//! A conta publica do RSA, `s^e mod n`, e a conferencia da chave. Adaptado do `rsa` 0.10.0-rc.18 (RustCrypto, MIT ou
//! Apache 2.0). Nada daqui toca numa chave privada: todos os numeros sao publicos.
pub use crypto_bigint::BoxedUint;
use crypto_bigint::{
    Integer, NonZero, Odd, Resize,
    modular::{BoxedMontyForm, BoxedMontyParams},
};
use std::fmt;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Error {
    InvalidModulus,
    InvalidExponent,
    ModulusTooLarge,
    PublicExponentTooSmall,
    PublicExponentTooLarge,
}
impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Error::InvalidModulus => "invalid modulus",
            Error::InvalidExponent => "invalid exponent",
            Error::ModulusTooLarge => "modulus too large",
            Error::PublicExponentTooSmall => "public exponent too small",
            Error::PublicExponentTooLarge => "public exponent too large",
        })
    }
}
impl std::error::Error for Error {}
pub type Result<T> = std::result::Result<T, Error>;

#[derive(Clone, Debug)]
pub struct RsaPublicKey {
    e: BoxedUint,
    n: BoxedMontyParams,
}
impl RsaPublicKey {
    pub const MIN_PUB_EXPONENT: u64 = 2;
    pub const MAX_PUB_EXPONENT: u64 = (1 << 33) - 1;
    /// Em bits. Uma chave maior que isso so serve para travar quem confere.
    pub const MAX_SIZE: usize = 8192;

    pub fn new(n: BoxedUint, e: BoxedUint) -> Result<Self> {
        if n.bit_width_vartime() as usize > Self::MAX_SIZE {
            return Err(Error::ModulusTooLarge);
        }
        if e >= n {
            return Err(Error::InvalidModulus);
        }
        if e.is_even().into() {
            return Err(Error::InvalidExponent);
        }
        if e < BoxedUint::from(Self::MIN_PUB_EXPONENT) {
            return Err(Error::PublicExponentTooSmall);
        }
        if e > BoxedUint::from(Self::MAX_PUB_EXPONENT) {
            return Err(Error::PublicExponentTooLarge);
        }
        let n = Odd::new(n).into_option().ok_or(Error::InvalidModulus)?;
        Ok(Self {
            e,
            n: BoxedMontyParams::new(n),
        })
    }
}

pub mod hazmat {
    use super::*;
    /// `m^e mod n`, sem preenchimento nem conferencia: quem chama confere o que saiu.
    pub fn rsa_encrypt(key: &RsaPublicKey, m: &BoxedUint) -> Result<BoxedUint> {
        let n: NonZero<BoxedUint> = key.n.modulus().as_nz_ref().clone();
        let m = m.rem_vartime(&n).resize_unchecked(key.n.bits_precision());
        Ok(BoxedMontyForm::new(m, &key.n).pow_bounded_exp(&key.e, key.e.bit_width()).retrieve())
    }
}

#[cfg(test)]
mod testes {
    use super::*;
    fn n(b: &[u8]) -> BoxedUint {
        BoxedUint::from_be_slice_vartime(b)
    }
    #[test]
    fn faz_a_conta_do_livro() {
        // n = 61 * 53, e = 17: 65 vira 2790.
        let k = RsaPublicKey::new(n(&[0x0c, 0xa1]), n(&[17])).unwrap();
        let b = hazmat::rsa_encrypt(&k, &n(&[65])).unwrap().to_be_bytes();
        assert_eq!(b[b.len() - 2..], [0x0a, 0xe6]);
    }
    #[test]
    fn recusa_chave_torta() {
        assert_eq!(RsaPublicKey::new(n(&[0x0c, 0xa0]), n(&[17])).unwrap_err(), Error::InvalidModulus);
        assert_eq!(RsaPublicKey::new(n(&[0x0c, 0xa1]), n(&[16])).unwrap_err(), Error::InvalidExponent);
        assert_eq!(RsaPublicKey::new(n(&[17]), n(&[0x0c, 0xa1])).unwrap_err(), Error::InvalidModulus);
        assert_eq!(RsaPublicKey::new(n(&[0xff; 1025]), n(&[3])).unwrap_err(), Error::ModulusTooLarge);
    }
    /// Uma assinatura de verdade, feita pelo OpenSSL com uma chave de 2048 bits criada so para este teste.
    #[test]
    fn abre_uma_assinatura_do_openssl() {
        let hexa = |s: &str| {
            (0..s.len())
                .step_by(2)
                .map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap())
                .collect::<Vec<_>>()
        };
        let modulo = "e5a1db51b261749389596af214846efd738c735204721d9577c406576d1272826d8a86f566b1ea91a37afac9ad04a5a9\
             dd421d21bb15cca53a28d4452ad14b889fbed29ced95f04395c4103bd3b412dd940fa1d6613ff379604129e4a1f41aae\
             432c711436a8914d703616f98b3240896ab513f6c3494e27ef0dffcbfc310bd318649915efa0d98f1f66c8cc4bfbbcef\
             76991fe787d49bdc502663e05da10ba0cc0bf5c95d354bab50ad989ca22875a44ea30063ce398d39641761d0cf7cd33d\
             78aa7cb3e8d6cebfd30c2905036f0af696fc29f19637d30cd5b7955f91c15142683f895563aa6f5ad5f0d24f4bdda61f\
             3dcc806b71590fcfe8bc4e17984c38c1";
        let assinatura = "072481f71fd3fdb4caac4ef333d7aff64b6dab5db7a395fae31cc0ec2169b46a79c6a3ccd7e437fd11a64af5435d8afe\
             a998758d3c3fad9440eeb2198beaf87283b54319b09209213ac3a2abafdc34a0bfb16dec83a6442bc290863b23f1e22f\
             e9455a4265fa14c86f816212ab037c6c2b0630a88a85ba17d72cc069f6f22219502b1fc37c42693e1f7d8732177e67e3\
             73c2cace93f887cbeffc0e27ec4725f80d9cff26b5f88d7d4232db13889f761da0156351f853ffc128a0f47dbe3a51e4\
             a87c1beed69756c21f611b52a659981d13128c738aa6d80c8ae3b04eebec24f7d9928b20091c91e0434d582a6ed6c154\
             fa64cab555815ff2ff38a4c77e9be9b8";
        let resumo = "4d671f6e9dfcde84d747a0b8cc5f289688af234ceea7d2117ce6451bc3efb693";
        let k = RsaPublicKey::new(n(&hexa(modulo)), n(&[1, 0, 1])).unwrap();
        let b = hazmat::rsa_encrypt(&k, &n(&hexa(assinatura))).unwrap().to_be_bytes();
        assert_eq!(b[..3], [0, 1, 0xff]);
        assert_eq!(b[b.len() - 32..], hexa(resumo)[..]);
    }
}
