import React from 'react';
import { Locator, Signal, SiteObject } from './BusinessSceneLayers';
import { MotionSprite } from './BusinessMotionArtwork';
import { CHAT_TYPES, PARTNER_CHATS, PARTNER_NETWORKS as NETWORKS } from './partnerNetworkContent';
import './PartnerNetworkScene.css';

const ChatIcon = () => <g aria-hidden="true"><path d="M-22-16h44q6 0 6 6v20q0 6-6 6H-7l-12 9 2-9h-5q-6 0-6-6v-20q0-6 6-6Z" fill="#f5dc73" /><path d="M-14-3h28m-28 9h20" stroke="#4b432b" strokeWidth="3" strokeLinecap="round" /></g>;
const AssociationIcon = () => <g aria-hidden="true" fill="#9bc9fa"><circle cy="-8" r="9" /><circle cx="-20" cy="-3" r="7" /><circle cx="20" cy="-3" r="7" /><path d="M-13 24V13q0-15 13-15t13 15v11Zm-22 0V14q0-11 11-11h4v21Zm55 0V3h4q11 0 11 11v10Z" /></g>;
const UnionIcon = () => <g aria-hidden="true" stroke="#bcb0f5" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><circle cx="-15" cy="-10" r="7" fill="#bcb0f5" /><circle cx="15" cy="-10" r="7" fill="#bcb0f5" /><path d="M-30 22V10q0-11 10-11l20 16L20-1q10 0 10 11v12M-14 23 0 12l14 11" /></g>;
const NetworkIcon = ({ index }: { index: number }) => index === 0 ? <ChatIcon /> : index === 1 ? <AssociationIcon /> : <UnionIcon />;
const ConnectionScene = () => <g className="cy-partner-scene cy-network-map">
    {NETWORKS.map((network, i) => {
        const x = 158 + i * 322;
        const d = `M${x} ${i === 1 ? 234 : 292}Q${x} 359 480 367`;
        return <g key={network.id} style={{ '--channel-order': i } as React.CSSProperties}>
            <path d={d} stroke={network.color} strokeOpacity=".35" strokeDasharray="6 7" strokeWidth="2" />
            <path d={d} className="cy-channel-route" pathLength="1" stroke={network.color} strokeWidth="2" />
            <Signal d={d} color={network.color} delay={i * 540} />
            <g transform={`translate(${x} 0)`}>
                <g className="cy-channel-hub">
                    <ellipse cy="206" rx="119" ry="33" fill="#092034" fillOpacity=".74" stroke={network.color} strokeOpacity=".7" />
                    <ellipse cy="203" rx="109" ry="25" stroke={network.color} strokeDasharray="4 8" opacity=".62" />
                    {i === 0 ? <g transform="translate(-66 78) rotate(-9 44 67)">
                        <rect width="89" height="138" rx="15" fill="#1d3547" stroke="#bacbd9" strokeWidth="3" />
                        <rect x="6" y="8" width="77" height="117" rx="10" fill="#87b1c5" />
                        <path d="M32 13h25" stroke="#1d3547" strokeWidth="6" strokeLinecap="round" />
                        {[0,1,2].map(j => <g key={j} transform={`translate(${j === 1 ? 26 : 12} ${32+j*28})`}>
                            <g className="cy-network-bubble" style={{ '--bubble':j } as React.CSSProperties}>
                                <rect width="50" height="19" rx="6" fill={j === 1 ? network.color : '#fff'} />
                                <path d="M9 7h32m-32 5h19" stroke="#4c6580" strokeWidth="2" />
                            </g>
                        </g>)}
                        <g transform="translate(107 41) scale(1.4)"><ChatIcon /></g>
                    </g> : i === 1
                        ? <MotionSprite moduleId="partner-network" tile={2} x={-88} y={66} width={176} height={169} object="association" />
                        : <SiteObject name="briefing" x={-84} y={66} width={168} height={164} />}
                    <text textAnchor="middle" fill={network.color} fontSize="26" fontWeight="750" y="52">{network.title}</text>
                    {i !== 1 && <text textAnchor="middle" y="277" fontSize="19" fontWeight="600" fill="#cfdfec">{network.activity}</text>}
                </g>
            </g>
        </g>;
    })}
    <g className="cy-network-center">
        <ellipse cx="480" cy="419" rx="152" ry="49" fill="#0b243b" stroke="#64c5ea" strokeWidth="2" />
        <ellipse className="cy-network-spectrum" cx="480" cy="419" rx="167" ry="58" stroke="#a6e8ff" strokeDasharray="46 8 3 9" />
        <MotionSprite moduleId="partner-network" tile={0} x={367} y={271} width={226} height={184} object="support-office" />
        <Locator x={344} y={414} /><Locator x={616} y={414} />
        <rect x="305" y="455" width="350" height="64" rx="10" fill="#0b283d" stroke="#5383a1" />
        <text x="480" y="483" textAnchor="middle" fill="#e4f9ff" fontSize="24" fontWeight="700">청연 지원센터</text>
        <text x="480" y="506" textAnchor="middle" fill="#bbd6e6" fontSize="16">공종 · 일정 · 가용팀을 함께 조율</text>
    </g>
</g>;

const ChatScene = ({ id }: { id: string }) => <g className="cy-partner-scene cy-partner-chat-scene">
    <text x="49" y="35" fill="#93bad2" fontSize="12" letterSpacing="2">SUPPORT EXCHANGE / THREE CONNECTED CHANNELS</text><text x="910" y="35" textAnchor="end" fill="#7193ad" fontSize="11">지원 대화 연출 예시</text>
    {NETWORKS.map((network, channel) => <g key={network.id} data-chat-channel={network.id} transform={`translate(${50 + channel * 294} 61)`}>
        <defs><clipPath id={`${id}-chat-${network.id}`}><rect x="8" y="87" width="256" height="237" rx="6" /></clipPath></defs>
        <rect width="272" height="354" rx="16" fill="#0c2437" stroke={network.color} strokeOpacity=".6" />
        <g transform="translate(30 29) scale(.5)"><NetworkIcon index={channel} /></g><text x="55" y="35" fill={network.color} fontSize="19" fontWeight="700">{network.title}</text>
        <circle cx="248" cy="29" r="4" fill="#9be1c6" className="cy-chat-activity" />
        <rect x="12" y="53" width="248" height="25" rx="5" fill="#18364a" /><text x="136" y="70" textAnchor="middle" fill="#adc7d7" fontSize="12">지원 요청 · 지원 가능 · 팀 모집</text>
        <g clipPath={`url(#${id}-chat-${network.id})`}><g transform="translate(0 88)"><g className="cy-chat-scroll" style={{ '--channel-delay': `${channel * 180}ms` } as React.CSSProperties}>
            {PARTNER_CHATS[network.id].map((message, index) => {
                const type = CHAT_TYPES[message.kind];
                return <g key={message.sender} transform={`translate(12 ${index * 60})`} data-chat-kind={message.kind}>
                    <g className="cy-chat-message" style={{ '--side': message.kind === 'available' ? '22px' : '-22px', '--message-delay': `${400 + index * 1220 + channel * 180}ms` } as React.CSSProperties}>
                        <rect width="248" height="53" rx="8" fill={type.background} stroke={type.color} strokeOpacity=".2" />
                        <rect x="9" y="9" width="53" height="15" rx="4" fill={type.color} fillOpacity=".15" /><text x="35" y="20" textAnchor="middle" fill={type.color} fontSize="10" fontWeight="700">{type.label}</text>
                        <text x="70" y="21" fill="#cbe2ef" fontSize="13">{message.sender}</text><text x="11" y="41" fill="#e5f0f7" fontSize="14" fontWeight="550">{message.text}</text>
                    </g>
                </g>;
            })}
        </g></g></g>
        <g className="cy-chat-typing" fill={network.color}><circle cx="21" cy="338" r="2" /><circle cx="29" cy="338" r="2" /><circle cx="37" cy="338" r="2" /><text x="47" y="342" fontSize="11">새로운 지원 메시지가 이어집니다</text></g>
    </g>)}
    {[186, 480, 774].map((x, i) => <g key={x}><path d={`M${x} 416V431H480V442`} stroke={NETWORKS[i].color} strokeOpacity=".4" strokeWidth="2" /><circle cx={x} cy="426" r="3" fill={NETWORKS[i].color} className="cy-chat-activity" /></g>)}
    <rect x="184" y="443" width="592" height="47" rx="14" fill="#14313f" stroke="#569693" />
    <text x="480" y="473" textAnchor="middle" fill="#c6e7e5" fontSize="19" fontWeight="700">청연 지원센터 · 요청과 회신을 모아 현장에 연결</text>
</g>;

const Shuttle = () => <g data-motion-object="partner-shuttle">
    <ellipse rx="88" ry="7" fill="#020913" opacity=".52" />
    <SiteObject name="shuttle" x={-88} y={-85} width={176} height={87} />
    {[-57, 43].map((x,i) => <g key={x} transform={`translate(${x} ${i ? -15 : -17})`}>
        <g className="cy-shuttle-rim">
            <circle r="7.8" fill="#1e3043" stroke="#aebccb" />
            <path d="M-7 0H7M0-7V7M-5-5 5 5M5-5-5 5" stroke="#acb6bf" strokeWidth="1.4" />
        </g>
    </g>)}
    <path d="M65-38l10 1 4 5-11-1Z" fill="#eafaff" />
</g>;

const SupportLane = ({ incoming, y, both }: { incoming: boolean; y: number; both: boolean }) => {
    const color = incoming ? '#91efd1' : '#ffce82';
    const arriving = incoming ? '청연 현장 지원 도착' : '협력사 현장 지원 도착';
    return <g transform={`translate(480 ${y})`} data-support-direction={incoming ? 'incoming' : 'outgoing'}
        style={{ '--trip-delay': both && incoming ? '670ms' : '0ms' } as React.CSSProperties}>
        <title>{incoming ? '협력 지원팀이 청연 현장으로 지원 옵니다' : '청연 지원팀이 협력사 현장으로 지원 갑니다'}</title>
        <rect x="-435" y="-81" width="870" height="105" rx="13" fill="#071724" fillOpacity=".83" />
        <g transform={incoming ? 'scale(-1 1)' : undefined}>
            <path d="M-398 0H398" stroke="#345064" strokeWidth="3" />
            <path d="M-391 12H391" stroke={color} strokeOpacity=".42" strokeWidth="3" strokeDasharray="22 10" />
            <path d="M-280 0H280" stroke={color} strokeWidth="3" className="cy-support-trace" pathLength="1" />
            <g transform="translate(280 0)"><g className="cy-shuttle"><Shuttle /></g></g>
            <path d="M374-63l16 18-16 18m20-36 16 18-16 18" stroke={color} strokeWidth="5" strokeLinejoin="round" />
        </g>
        <g className="cy-support-start">
            <text y="-39" x={incoming ? -201 : 201} textAnchor="middle" fill={color} fontSize="20" fontWeight="700">{incoming ? '← 협력팀 출발' : '청연팀 출발 →'}</text>
        </g>
        <g className="cy-support-end">
            <rect x="-139" y="-64" width="278" height="48" rx="24" fill="#12334a" stroke={color} />
            <path d="m-112-40 7 7 12-14" stroke={color} strokeWidth="3" strokeLinecap="round" />
            <text x="14" y="-32" textAnchor="middle" fill={color} fontSize="21" fontWeight="700">{arriving}</text>
        </g>
    </g>;
};

const ExchangeScene = ({ step }: { step: number }) => {
    const both = step === 4;
    return <g className="cy-partner-scene cy-partner-exchange">
        {NETWORKS.map((network, i) => <g key={network.id} transform={`translate(${110 + i*298} 47)`}>
            <g transform="scale(.6)"><NetworkIcon index={i} /></g>
            <text x="30" y="8" fill={network.color} fontSize="21" fontWeight="700">{network.title}</text>
        </g>)}
        <g className="cy-partner-sites">
            <ellipse cx="200" cy="235" rx="134" ry="24" fill="#081b2b" stroke="#83e6ff" />
            <ellipse cx="760" cy="235" rx="134" ry="24" fill="#081b2b" stroke="#ffce82" />
            <MotionSprite moduleId="manpower-supply" tile={0} x={95} y={78} width={208} height={173} object="company-site" />
            <MotionSprite moduleId={step === 3 ? 'partner-network' : 'system-dongbari-scaffolding'} tile={1} x={652} y={79} width={216} height={181} object="partner-site" />
            <g transform="translate(480 164)">
                <text textAnchor="middle" y="-26" fontSize="18" fill="#cbe1ef">청연 지원센터</text>
                <text textAnchor="middle" y="16" fontWeight="750" fontSize="30" fill={step === 2 ? '#ffce82' : '#a7f1e2'}>
                    {both ? '상호 지원' : step === 2 ? '지원 보내기 →' : '← 지원 받기'}
                </text>
                <text textAnchor="middle" y="51" fontSize="17" fill="#adc7d7">공종과 일정 조율</text>
            </g>
            <text x="200" y="284" fontWeight="700" fill="#beeaff" textAnchor="middle" fontSize="22">청연 현장</text>
            <text x="760" y="284" fontWeight="700" fill="#ffda9f" textAnchor="middle" fontSize="22">협력사 현장</text>
        </g>
        {step !== 3 && <SupportLane incoming={false} both={both} y={both ? 377 : 422} />}
        {step !== 2 && <SupportLane incoming both={both} y={both ? 487 : 422} />}
        {!both && <text x="480" y="493" textAnchor="middle" fill="#c1d6e6" fontSize="19">
            {step === 2 ? '청연 지원팀이 협력사 현장에 합류합니다.' : '협력 지원팀이 청연 현장에 합류합니다.'}
        </text>}
    </g>;
};

export const PartnerNetworkDetails = ({ step }: { step: number }) => <div className="cy-partner-summary" role="group" aria-label="협력 네트워크와 상호 지원 방향">
    <div className="cy-partner-channels">{NETWORKS.map(network => <p key={network.id}><strong style={{ color: network.color }}>{network.title}</strong><span>{network.activity}</span></p>)}</div>
    <p><span className="cy-partner-out-label">지원 보내기 →</span> 청연팀이 협력사 현장으로</p><p><span className="cy-partner-in-label">← 지원 받기</span> 협력팀이 청연 현장으로</p>
    {step === 1 && <details className="cy-partner-chat-transcript"><summary>채팅 예시 펼쳐보기</summary><p>지원 흐름을 설명하기 위한 가상의 대화입니다.</p>{NETWORKS.map(network => <section key={network.id} aria-label={`${network.title} 채팅 예시`}><h5 style={{ color: network.color }}>{network.title}</h5><ol>{PARTNER_CHATS[network.id].map(message => <li key={message.sender}><span style={{ color: CHAT_TYPES[message.kind].color }}>{CHAT_TYPES[message.kind].label} · {message.sender}</span><p>{message.text}</p></li>)}</ol></section>)}</details>}
</div>;

export default function PartnerNetworkScene({ step, id }: { step: number; id: string }) { return step === 0 ? <ConnectionScene /> : step === 1 ? <ChatScene id={id} /> : <ExchangeScene step={step} />; }
