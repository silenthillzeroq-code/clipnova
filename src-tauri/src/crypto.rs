/// Shared DPAPI encryption/decryption helpers (Windows user-scoped).
/// On non-Windows platforms, these are no-ops (passthrough).

/// Encrypt bytes with Windows DPAPI (user-scoped)
#[cfg(target_os = "windows")]
pub fn dpapi_encrypt(data: &[u8]) -> Result<Vec<u8>, String> {
    use windows_sys::Win32::Foundation::*;
    use windows_sys::Win32::Security::Cryptography::*;

    if data.is_empty() {
        return Ok(Vec::new());
    }

    unsafe {
        let mut input = CRYPT_INTEGER_BLOB {
            cbData: data.len() as u32,
            pbData: data.as_ptr() as *mut u8,
        };
        let mut output = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: std::ptr::null_mut(),
        };

        let result = CryptProtectData(
            &mut input,
            std::ptr::null(),     // description
            std::ptr::null_mut(), // entropy (none — user-scoped)
            std::ptr::null_mut(), // reserved
            std::ptr::null_mut(), // prompt
            0,                    // flags
            &mut output,
        );

        if result == 0 {
            return Err("DPAPI CryptProtectData failed".to_string());
        }

        let encrypted = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        LocalFree(output.pbData as _);
        Ok(encrypted)
    }
}

/// Decrypt bytes with Windows DPAPI (user-scoped)
#[cfg(target_os = "windows")]
pub fn dpapi_decrypt(data: &[u8]) -> Result<Vec<u8>, String> {
    use windows_sys::Win32::Foundation::*;
    use windows_sys::Win32::Security::Cryptography::*;

    if data.is_empty() {
        return Ok(Vec::new());
    }

    unsafe {
        let mut input = CRYPT_INTEGER_BLOB {
            cbData: data.len() as u32,
            pbData: data.as_ptr() as *mut u8,
        };
        let mut output = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: std::ptr::null_mut(),
        };

        let result = CryptUnprotectData(
            &mut input,
            std::ptr::null_mut(), // description
            std::ptr::null_mut(), // entropy
            std::ptr::null_mut(), // reserved
            std::ptr::null_mut(), // prompt
            0,                    // flags
            &mut output,
        );

        if result == 0 {
            return Err("DPAPI CryptUnprotectData failed".to_string());
        }

        let decrypted = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        LocalFree(output.pbData as _);
        Ok(decrypted)
    }
}

#[cfg(not(target_os = "windows"))]
pub fn dpapi_encrypt(data: &[u8]) -> Result<Vec<u8>, String> {
    Ok(data.to_vec())
}
#[cfg(not(target_os = "windows"))]
pub fn dpapi_decrypt(data: &[u8]) -> Result<Vec<u8>, String> {
    Ok(data.to_vec())
}
