import type { ICredentialType, INodeProperties } from 'n8n-workflow';

export class IoBrokerApi implements ICredentialType {
	name = 'iobrokerApi';
	icon = 'file:ioBroker.svg' as const;

	displayName = 'ioBroker Admin API';

	documentationUrl = 'https://www.iobroker.net/';

	properties: INodeProperties[] = [
		{
			displayName: 'Protocol',
			name: 'protocol',
			required: true,
			type: 'options',
			options: [
				{ name: 'HTTP', value: 'http' },
				{ name: 'HTTPS', value: 'https' },
			],
			default: 'http',
			description: 'Protocol used by the ioBroker Admin instance',
		},
		{
			displayName: 'Host',
			name: 'host',
			required: true,
			type: 'string',
			default: '',
			placeholder: 'localhost',
			description: 'Hostname or IP address of the ioBroker Admin instance',
		},
		{
			displayName: 'Port',
			name: 'port',
			required: true,
			type: 'number',
			default: 8081,
			description: 'Port of the ioBroker Admin instance',
		},
		{
			displayName: 'Username',
			name: 'username',
			type: 'string',
			default: '',
			description: 'Optional ioBroker username when Admin authentication is enabled',
		},
		{
			displayName: 'Password',
			name: 'password',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			description: 'Optional ioBroker password when Admin authentication is enabled',
		},
	];
}
