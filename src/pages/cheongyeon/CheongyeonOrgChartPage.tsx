import React, { useMemo } from 'react';
import { useOrganizationTree } from './hooks/useOrganizationTree';
import { numberedOrganization } from './organizationModel';
import OrganizationView from './OrganizationView';

export default function CheongyeonOrgChartPage() {
    const { data, ...state } = useOrganizationTree();
    const { siteError } = state;
    const model = useMemo(() => data && ({
        groups: numberedOrganization(data, !siteError), sites: data.sites,
    }), [data, siteError]);
    return <OrganizationView {...state} data={model} />;
}
