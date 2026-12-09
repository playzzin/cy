import React from 'react';
import styled from 'styled-components';

const SignatureLine = styled.div`
  display: grid;
  place-items: center;
  min-height: 80px;
  font-size: 1.4rem;
  font-weight: 700;
  color: #374151;

  @media print {
    min-height: 64px;
    font-size: 1.08rem;
  }
`;

const SealMark = styled.span`
  position: relative;
  display: inline-block;
  white-space: nowrap;
`;

const OfficialSeal = styled.span`
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 80px;
  height: 80px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: rgba(220, 38, 38, 0.9);
  font-size: 1.1rem;
  font-weight: 900;
  line-height: 1.2;
  pointer-events: none;
  mix-blend-mode: multiply;

  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    opacity: 0.8;
  }

  @media print {
    width: 64px;
    height: 64px;
    font-size: 0.95rem;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
`;

const getSealText = (companyName?: string) => {
  const name = companyName?.replace(/\(주\)|주식회사/g, '').trim() || '회사';
  return name.length <= 4 ? [name, '인'] : [name.slice(0, 2), `${name.slice(2, 4)}인`];
};

type CertificateSignatureProps = {
  ceoName?: string;
  companyName?: string;
  sealUrl: string | null;
  includeStamp: boolean;
};

export const CertificateSignature = ({ ceoName, companyName, sealUrl, includeStamp }: CertificateSignatureProps) => (
  <SignatureLine>
    <span data-certificate-signature>
      대표이사 {ceoName || 'OOO'}{' '}
      <SealMark data-certificate-seal-mark>
        (인)
        {includeStamp && (
          <OfficialSeal>
            {sealUrl ? (
              <img src={sealUrl} alt="직인" />
            ) : (
              getSealText(companyName).map((line, index) => <span key={index}>{line}</span>)
            )}
          </OfficialSeal>
        )}
      </SealMark>
    </span>
  </SignatureLine>
);
